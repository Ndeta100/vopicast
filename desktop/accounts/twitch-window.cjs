const { app, safeStorage, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const createSafe = require('./safe.cjs')
const { createTwitch, explain } = require('./twitch.cjs')

// The public ID of the app registered with Twitch. It is not a secret. Without it, the window
// offers the stream key.
function readClient() {
  try {
    const file = path.join(__dirname, '..', '..', 'twitch-app.json')
    const { client_id: id } = JSON.parse(fs.readFileSync(file, 'utf8'))
    return /^[a-z0-9]{10,64}$/i.test(id) ? { id } : null
  } catch {
    return null
  }
}

module.exports = function bindTwitch(win, bridge) {
  const twitch = createTwitch({
    client: readClient(),
    safe: createSafe(path.join(app.getPath('userData'), 'twitch.bin'), safeStorage),
    ...module.exports.testing,
  })
  const handle = (name, fn) =>
    bridge.handle('twitch:' + name, async () => {
      try {
        return { ok: true, ...(await fn()) }
      } catch (error) {
        console.warn('Vopicast Twitch', name, error.reason || error)
        return {
          ok: false,
          note: explain(error),
          signedOut: error.reason === 'expired',
          fix: error.reason === 'notReady',
        }
      }
    })
  handle('status', () => twitch.status())
  handle('begin', async () => {
    const { url, ...flow } = await twitch.begin()
    await shell.openExternal(url)
    return flow
  })
  handle('poll', async () => {
    const channel = await twitch.poll()
    if (channel) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
    return { channel, login: twitch.login() }
  })
  handle('cancel', async () => twitch.cancel())
  handle('prepare', () => twitch.prepare())
  handle('sign-out', () => twitch.signOut())
  return twitch
}
