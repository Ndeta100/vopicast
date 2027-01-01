const { globalShortcut } = require('electron')
// The same number as on the scene, so there is nothing to remember. F10 is the microphone, F11
// saves a clip and F12 zooms in to read.
const actions = { 10: 'mic', 11: 'clip', 12: 'read' }
for (let i = 1; i <= 9; i++) actions[i] = 'scene:' + i

// Work while a game has focus. Rare combinations avoid taking keys from other apps.
module.exports = function bindShortcuts(win, bridge) {
  const keys = Object.keys(actions).map((n) => 'Control+Shift+F' + n)
  const clear = () => keys.forEach((key) => globalShortcut.unregister(key))
  bridge.handle('studio:shortcuts', (enabled) => {
    clear()
    if (!enabled) return []
    return keys.filter((key, i) => {
      const action = Object.values(actions)[i]
      try {
        return !globalShortcut.register(key, () => bridge.send('studio:shortcut', action))
      } catch {
        return true
      }
    })
  })
  win.on('closed', clear)
}
