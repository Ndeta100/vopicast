// Both plans in the real window: signing in with ChatGPT, and the Claude app working the studio
// through the real extension file. OpenAI is a stand-in and the browser is played by the test.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { app, shell } = require('electron')
const { spawn } = require('node:child_process')
const google = require('./google-stand-in.cjs')
const hosts = {}
require('../desktop/accounts/youtube-window.cjs').testing = { client: { id: 'test-app' }, hosts }
const { start, run, click, waitFor, delay, receive, goLive, tmp } = require('./studio.cjs')('plans')
const standIn = require('./openai-stand-in.cjs')
const ADDRESS = 'rtmp://127.0.0.1:19487/live'
const shown = (selector) => run(`document.querySelector('${selector}')?.innerText||''`)
async function until(what, check) {
  for (let i = 0; i < 60; i++) {
    if (await check()) return
    await delay(150)
  }
  throw Error('Timed out waiting for ' + what)
}
async function shot(name) {
  const { BrowserWindow } = require('electron')
  const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}

start(async () => {
  console.log(tmp)
  const openai = await standIn()
  const youtube = await google()
  Object.assign(hosts, youtube.hosts)
  const service = require('../build/assistant.cjs')
  const { signIn, createSession, createConversation } = service
  service.signIn = (options) => signIn({ ...options, auth: openai.url })
  service.createSession = (account, options) =>
    createSession(account, { ...options, auth: openai.url })
  service.createConversation = (id, key) => createConversation(id, key, { baseURL: openai.url })
  const opened = []
  shell.openExternal = async (url) => {
    opened.push(url)
    if (url.includes('/authorize')) openai.browser()(url)
    if (url.startsWith(hosts.auth)) youtube.browser()(url)
  }
  shell.openPath = async (file) => (opened.push(file), '')

  await click('Assistant')
  await delay(300)
  await shot('connect')
  await click('Continue with ChatGPT')
  await until('the plan notice', async () =>
    (await shown('#panel-assistant')).includes('using your ChatGPT plan'),
  )
  await shot('chatgpt')
  const stored = fs.readFileSync(path.join(tmp, 'assistant.bin'))
  assert(!stored.includes('access-1') && !stored.includes('refresh-1'), 'Tokens must be encrypted')
  openai.wait = 700
  openai.replies = [
    openai.answer(openai.call('change_setting', { setting: 'opening_title', value: 'Game night' })),
    openai.answer(openai.say('Your title is Game night.')),
  ]
  await run(
    `{const el=document.querySelector('[aria-label="Ask the assistant"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Title: Game night');el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
  )
  await click('Send')
  // The notice leaves with the first message, and dots show that something is happening.
  assert(!(await shown('#panel-assistant')).includes('using your ChatGPT plan'))
  const moving = await run(
    `[...document.querySelectorAll('.thinking i')].map(i=>i.getAnimations()[0]?.playState).join()`,
  )
  assert.equal(moving, 'running,running,running')
  await shot('thinking')
  await until('the answer', async () =>
    (await shown('#panel-assistant')).includes('Your title is Game night.'),
  )
  await delay(300)
  await shot('answer')
  openai.wait = 0
  await click('Manage usage')
  assert.equal(opened.at(-1), 'https://chatgpt.com/settings/usage')
  await click('Disconnect')
  await until('sign out', () => openai.seen.revoke.length === 1)

  app.getApplicationNameForProtocol = () => ''
  await click('Connect my Claude app')
  await until('directions to the Claude app', async () =>
    (await shown('#panel-assistant')).includes('Install the Claude app first'),
  )
  await click('Get the Claude app')
  assert.equal(opened.at(-1), 'https://claude.ai/download')
  app.getApplicationNameForProtocol = () => 'Claude'

  // The Claude app starts this same file from inside the extension.
  await click('Connect my Claude app')
  await until('the Claude app panel', async () =>
    (await shown('#panel-assistant')).includes('Claude app'),
  )
  assert.match(opened.at(-1), /Vopicast\.mcpb$/)
  assert(fs.existsSync(opened.at(-1)))
  await shot('claude')
  // The extension looks in APPDATA\\vopicast, so point that at this test's folder.
  const data = path.join(tmp, 'appdata')
  fs.mkdirSync(data)
  fs.symlinkSync(tmp, path.join(data, 'vopicast'), 'junction')
  const child = spawn(process.execPath, [path.join(__dirname, '../build/claude-app.cjs')], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', APPDATA: data },
    windowsHide: true,
  })
  child.stderr.on('data', (text) => console.error(text.toString()))
  const waiting = new Map()
  let text = '',
    count = 0
  child.stdout.on('data', (chunk) => {
    text += chunk
    const lines = text.split('\n')
    text = lines.pop()
    for (const line of lines) {
      const message = JSON.parse(line)
      waiting.get(message.id)?.(message.result)
    }
  })
  const send = (method, params) =>
    new Promise((resolve) => {
      waiting.set(++count, resolve)
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: count, method, params }) + '\n')
    })
  const use = async (name, input = {}) => {
    const { content, isError } = await send('tools/call', { name, arguments: input })
    return { note: content[0].text, isError }
  }
  try {
    await send('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    })
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
    const { tools } = await send('tools/list', {})
    assert.equal(tools.length, 14)
    const studio = JSON.parse((await use('get_studio')).note)
    assert.equal(studio.settings.opening_title, 'Game night')
    await use('change_setting', { setting: 'opening_title', value: 'From Claude' })
    assert.equal(JSON.parse((await use('get_studio')).note).settings.opening_title, 'From Claude')

    // Preparing the YouTube page by asking.
    assert.equal(studio.youtube, 'not signed in')
    await click('Go live')
    await click('YouTube')
    await click('Continue with YouTube')
    await until('YouTube', async () => (await shown('dialog.stream')).includes('Test channel'))
    await run(`document.querySelector('dialog.stream').close();0`)
    const wrote = await use('set_stream_details', {
      title: 'Ranked climb with Claude',
      description: 'Going for gold tonight.',
      who_can_watch: 'only_me',
    })
    assert.match(wrote.note, /Saved for the next stream/)
    const wish = { text: 'ROAD TO GOLD', colors: 'Ember', picture_name: '', place: 'behind_words' }
    const onCard = await use('make_thumbnail', { ...wish, background: 'stream_picture' })
    assert.match(onCard.note, /title card is showing/)
    const made = await use('make_thumbnail', { ...wish, background: 'artwork' })
    assert.match(made.note, /Made and saved/)
    assert.deepEqual(JSON.parse((await use('get_studio')).note).youtube, {
      title: 'Ranked climb with Claude',
      description: 'Going for gold tonight.',
      who_can_watch: 'Only me',
      thumbnail: 'chosen',
    })
    await click('Controls')
    await delay(300)
    await shot('asked')

    receive(ADDRESS + '/test', 'live.flv')
    await goLive(ADDRESS)
    await waitFor('Sending')
    await click('Controls')
    const ending = use('control_output', { action: 'end_stream' })
    await until('the question', async () => (await shown('.question')).includes('End your stream'))
    await shot('question')
    await click('No')
    assert.match((await ending).note, /still running/)
    await waitFor('Sending')
    const accepted = use('control_output', { action: 'end_stream' })
    await until('the question again', async () => !!(await shown('.question')))
    await click('Yes')
    assert.match((await accepted).note, /ending/)
    await waitFor('Preview')

    await click('Disconnect')
    assert(!fs.existsSync(path.join(tmp, 'control.json')))
    const closed = await use('get_studio')
    assert(closed.isError && closed.note.includes('not connected'))
    console.log('Plans passed')
  } finally {
    child.kill()
    youtube.close()
    openai.close()
  }
})
