const { app, safeStorage, shell } = require('electron')
const path = require('node:path')
const createSafe = require('../accounts/safe.cjs')
const createRemote = require('./remote.cjs')

const CLAUDE_APP = 'claude-app'
const EXTENSION = path.join(__dirname, '..', '..', 'build', 'Vopicast.mcpb')

// Keys and sign-ins stay in this process, encrypted on disk. The window only learns which one is used.
module.exports = function bindAssistant(win, bridge) {
  // Built from providers.cjs and loaded on first use, so the app starts just as fast without an assistant.
  const load = () => require('../../build/assistant.cjs')
  const safe = createSafe(path.join(app.getPath('userData'), 'assistant.bin'), safeStorage)
  const saved = () => safe.read().catch(() => ({}))
  const waiting = new Map()
  const remote = createRemote(app.getPath('userData'), run)
  let talk = null,
    session = null,
    asking = null,
    signingIn = null,
    calls = 0
  const handle = (name, fn) => bridge.handle('assistant:' + name, fn)

  function resume(record) {
    const { createConversation, createSession } = load()
    if (record.provider !== 'chatgpt') return createConversation(record.provider, record.key)
    session = createSession(record.account, {
      save: (account) => safe.write({ provider: 'chatgpt', account }),
    })
    return createConversation('chatgpt', session.token)
  }
  // Tries the new connection before replacing the one that works.
  async function adopt(record) {
    const next = resume(record)
    try {
      await next.check()
    } catch (error) {
      return { ok: false, note: next.explain(error) }
    }
    try {
      await safe.write(record)
    } catch {
      return { ok: false, note: 'Windows could not store the sign-in safely.' }
    }
    stop()
    remote.stop()
    talk = next
    return { ok: true }
  }

  handle('status', async () => {
    const { provider = '' } = await saved()
    if (provider === CLAUDE_APP) await remote.start().catch(() => {})
    return provider
  })
  handle('page', (provider) => {
    if (provider === CLAUDE_APP) return shell.openExternal('https://claude.ai/download')
    const { providers } = load()
    if (Object.hasOwn(providers, provider)) return shell.openExternal(providers[provider].keys)
  })
  handle('connect', async ({ provider, key }) => {
    if (!['claude', 'openai'].includes(provider) || !/^\S{20,400}$/.test(String(key)))
      return { ok: false, note: 'That does not look like a complete key. Copy it again.' }
    const { account } = await saved()
    return adopt({ provider, key, account })
  })
  handle('sign-in', async () => {
    signingIn?.abort()
    const attempt = (signingIn = new AbortController())
    const { signIn, explainSignIn } = load()
    try {
      const { account } = await saved()
      const next = await signIn({
        open: (url) => shell.openExternal(url),
        saved: account,
        signal: attempt.signal,
      })
      if (win.isMinimized()) win.restore()
      win.focus()
      return await adopt({ provider: 'chatgpt', account: next })
    } catch (error) {
      return { ok: false, note: explainSignIn(error) }
    } finally {
      if (signingIn === attempt) signingIn = null
    }
  })
  handle('sign-in-stop', () => signingIn?.abort())
  handle('claude-app', async () => {
    // Windows opens the extension with the Claude app, which asks the person to install it.
    // Without that app, Windows would only offer a confusing list of other programs.
    const installed = !!app.getApplicationNameForProtocol('claude://')
    if (!installed || (await shell.openPath(EXTENSION)))
      return { ok: false, missing: true, note: 'Install the Claude app first, then try again.' }
    try {
      await remote.start()
      const { account } = await saved()
      await safe.write({ provider: CLAUDE_APP, account })
    } catch {
      remote.stop()
      return { ok: false, note: 'Vopicast could not open the connection. Restart it.' }
    }
    stop()
    talk = null
    return { ok: true }
  })
  handle('forget', async () => {
    stop()
    remote.stop()
    talk = null
    const { provider, account } = await saved()
    let ended = true
    if (provider === 'chatgpt') {
      session ??= load().createSession(account, { save: async () => {} })
      ended = await session.end()
    }
    session = null
    // OpenAI asks apps to reuse the same registration when the same person returns.
    if (account)
      await safe.write({
        account: { host: account.host, client: account.client, subject: account.subject },
      })
    else await safe.clear()
    return ended
  })
  handle('clear', () => {
    stop()
    talk = null
  })
  // Words arrive far faster than anyone reads. A few updates a second look smooth and cost little.
  const reply = {
    text: '',
    timer: null,
    write(text) {
      this.text = text
      this.timer ??= setTimeout(() => this.flush(), 60)
    },
    flush() {
      if (this.timer) bridge.send('assistant:text', this.text)
      this.drop()
    },
    drop() {
      clearTimeout(this.timer)
      this.timer = null
    },
  }
  handle('ask', async (text) => {
    if (asking || typeof text !== 'string') return { ok: false, note: 'One moment.' }
    const turn = (asking = new AbortController())
    const write = (text) => asking === turn && reply.write(text)
    try {
      talk ??= resume(await safe.read())
      const current = talk
      try {
        return { ok: true, note: await current.ask(text.slice(0, 8000), run, turn.signal, write) }
      } catch (error) {
        return { ok: false, note: turn.signal.aborted ? 'Stopped.' : current.explain(error) }
      }
    } catch {
      return { ok: false, note: 'Connect the assistant again.' }
    } finally {
      reply.drop()
      if (asking === turn) asking = null
    }
  })
  // The window owns the studio, so it carries out each action and reports back.
  function run(name, input) {
    const id = ++calls
    // Words before an action belong above it.
    reply.flush()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => settle({ ok: false, note: 'No answer from the person. Nothing changed.' }),
        120000,
      )
      const abandon = () => {
        clearTimeout(timer)
        waiting.delete(id)
        reject(Error('Stopped'))
      }
      asking?.signal.addEventListener('abort', abandon, { once: true })
      const settle = (result) => {
        clearTimeout(timer)
        waiting.delete(id)
        resolve(result)
      }
      waiting.set(id, settle)
      bridge.send('assistant:run', { id, name, input })
    })
  }
  bridge.on('assistant:result', ({ id, ok, note }) =>
    waiting.get(id)?.({ ok: ok === true, note: String(note).slice(0, 8000) }),
  )
  // A question may come while the person is in the Claude app, so the taskbar button lights up.
  bridge.on('assistant:attention', () => {
    if (!win.isFocused()) win.flashFrame(true)
  })
  function stop() {
    asking?.abort()
    asking = null
    waiting.forEach((settle) => settle({ ok: false, note: 'Stopped.' }))
  }
  handle('stop', stop)
  win.on('closed', () => {
    signingIn?.abort()
    stop()
    remote.stop()
  })
}
