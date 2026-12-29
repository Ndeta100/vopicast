const { app, safeStorage, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const createSafe = require('./safe.cjs')
const createYoutube = require('./youtube.cjs')
const { explain } = createYoutube

// The file Google gives the app's owner. It stays out of the public code, as Google requires.
function readClient(file = path.join(__dirname, '..', '..', 'youtube-app.json')) {
  try {
    const { installed } = JSON.parse(fs.readFileSync(file, 'utf8'))
    return installed.client_id ? { id: installed.client_id, secret: installed.client_secret } : null
  } catch {
    return null
  }
}

// What the window may ask for. The sign-in and the stream key never leave this process.
module.exports = function bindYoutube(win, bridge) {
  const youtube = createYoutube({
    client: readClient(),
    safe: createSafe(path.join(app.getPath('userData'), 'youtube.bin'), safeStorage),
    ...module.exports.testing,
  })
  let signingIn = null
  const handle = (name, fn) =>
    bridge.handle('youtube:' + name, async (value) => {
      try {
        return { ok: true, ...(await fn(value)) }
      } catch (error) {
        console.warn('Vopicast YouTube', name, error.reason || error)
        return {
          ok: false,
          note: explain(error),
          signedOut: /^(expired|authError)$/.test(error.reason),
          // These are put right on YouTube's own page.
          fix: /^(liveStreamingNotEnabled|livePermissionBlocked)$/.test(error.reason),
        }
      }
    })
  handle('status', () => youtube.status())
  handle('sign-in', async () => {
    signingIn?.abort()
    const attempt = (signingIn = new AbortController())
    try {
      const channel = await youtube.signIn({
        open: (url) => shell.openExternal(url),
        signal: attempt.signal,
      })
      return { channel }
    } finally {
      // Bring Vopicast back for good and bad news, unless the person cancelled.
      if (!attempt.signal.aborted) {
        if (win.isMinimized()) win.restore()
        win.focus()
      }
      if (signingIn === attempt) signingIn = null
    }
  })
  handle('sign-in-stop', async () => signingIn?.abort())
  handle('sign-out', async () => ({ ended: await youtube.signOut() }))
  handle('prepare', (details) => youtube.prepare(details))
  handle('live', async () => ({ live: await youtube.live() }))
  handle('change', (details) => youtube.change(details))
  handle('finish', () => youtube.finish())
  return youtube
}
