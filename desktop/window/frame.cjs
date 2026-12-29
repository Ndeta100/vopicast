const { app, screen } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const titleBar = (night) => ({
  color: night ? '#050607' : '#f1f2f4',
  symbolColor: night ? '#9298a1' : '#5c636d',
  height: 64,
})

// Ignore a saved position on a display that is no longer connected.
function visible({ x, y, width, height }) {
  const area = screen.getDisplayMatching({ x, y, width, height }).workArea
  return (
    x + width >= area.x + 80 &&
    x <= area.x + area.width - 80 &&
    y >= area.y - 10 &&
    y <= area.y + area.height - 80 &&
    width <= area.width + 20 &&
    height <= area.height + 20
  )
}

// Remembers where the window was and which theme its title bar used.
module.exports = function createFrame() {
  const file = path.join(app.getPath('userData'), 'window.json')
  let place = {}
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (visible(saved.bounds)) place = saved
  } catch {}
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  return {
    options: {
      width: Math.min(width, 1440),
      height: Math.min(height, 900),
      ...place.bounds,
      backgroundColor: place.night === false ? '#f1f2f4' : '#050607',
      titleBarStyle: 'hidden',
      titleBarOverlay: titleBar(place.night !== false),
    },
    bind(win, bridge) {
      // Show a finished window instead of an empty one.
      win.once('ready-to-show', () => {
        if (place.maximized) win.maximize()
        win.show()
      })
      bridge.on('studio:theme', (night) => {
        place.night = night === true
        win.setTitleBarOverlay(titleBar(place.night))
      })
      // Leaves this window out of screen sharing, so viewers never see a studio inside a studio.
      bridge.on('studio:hide-self', (hidden) => win.setContentProtection(hidden === true))
      for (const [event, visible] of [
        ['minimize', false],
        ['hide', false],
        ['restore', true],
        ['show', true],
      ])
        win.on(event, () => bridge.send('studio:visible', visible))
      win.on('close', () => {
        place = { ...place, bounds: win.getNormalBounds(), maximized: win.isMaximized() }
        try {
          fs.writeFileSync(file, JSON.stringify(place))
        } catch {}
      })
    },
  }
}
