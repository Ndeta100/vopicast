const { screen } = require('electron')
const shared = require('./shared.cjs')
const { displayOf } = require('./displays.cjs')

const EVERY = 50

// Where the mouse is on the shared screen, from 0 to 1. Nothing for a single window, or while the
// mouse is on another monitor.
function placeOnScreen(source, mouse, all) {
  const bounds = source?.id.startsWith('screen:') && displayOf(source, all)?.bounds
  if (!bounds) return null
  const x = (mouse.x - bounds.x) / bounds.width
  const y = (mouse.y - bounds.y) / bounds.height
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null
}

// Only asked for while someone zooms in to read.
function bindPointer(win, bridge) {
  let timer
  const stop = () => clearInterval(timer)
  function look() {
    const place = placeOnScreen(shared.source, screen.getCursorScreenPoint())
    if (place) bridge.send('capture:pointer', place)
  }
  bridge.on('capture:follow-pointer', (on) => {
    stop()
    if (on !== true) return
    look()
    timer = setInterval(look, EVERY)
  })
  win.webContents.on('render-process-gone', stop)
  win.webContents.on('did-start-loading', stop)
  win.on('closed', stop)
}
module.exports = { bindPointer, placeOnScreen }
