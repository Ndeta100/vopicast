const { shell } = require('electron')

const CHAT = 'https://www.youtube.com/live_chat'
const ROOM = 'youtube-chat'

// YouTube's own chat page, shown inside the Chat tab. Asking YouTube's programming interface for
// chat instead would use up the daily limit that everybody using Vopicast shares within hours.
module.exports = function bindChat(win, bridge) {
  // Writing needs the person's own browser, where they are signed in.
  bridge.handle('chat:open', (video) => {
    if (/^[\w-]{11}$/.test(video)) shell.openExternal(`${CHAT}?v=${video}&is_popout=1`)
  })
  const contents = win.webContents
  contents.on('will-attach-webview', (event, preferences, { src, partition }) => {
    // Only this page, without any access to Vopicast or the PC, whatever the window asks for.
    delete preferences.preload
    preferences.nodeIntegration = false
    preferences.contextIsolation = true
    preferences.sandbox = true
    if (!src.startsWith(CHAT + '?') || partition !== ROOM) event.preventDefault()
  })
  contents.on('did-attach-webview', (_, page) => {
    page.setAudioMuted(true)
    page.session.setPermissionRequestHandler((_, name, done) => done(false))
    page.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//.test(url)) shell.openExternal(url)
      return { action: 'deny' }
    })
    const guard = (event) => {
      if (!event.isMainFrame) return
      const { protocol, hostname, pathname } = new URL(event.url)
      const chat = hostname === 'www.youtube.com' && pathname.startsWith('/live_chat')
      // In some countries Google asks about cookies before it shows anything.
      const consent = hostname === 'consent.youtube.com'
      if (protocol === 'https:' && (chat || consent)) return
      event.preventDefault()
      // Signing in belongs in the person's own browser, on the page of the same chat.
      const signIn = hostname === 'accounts.google.com' || /signin/i.test(pathname)
      if (protocol === 'https:') shell.openExternal(signIn ? page.getURL() : event.url)
    }
    page.on('will-navigate', guard)
    page.on('will-redirect', guard)
  })
}
