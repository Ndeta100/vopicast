const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const createBridge = require('./bridge.cjs')
const createFrame = require('./window/frame.cjs')
const tune = require('./performance.cjs')
const graphics = require('./graphics.cjs')
const { createLog } = require('./log.cjs')
const moveSettings = require('./window/move.cjs')
const bindOutput = require('./output/output.cjs')
const bindRecovery = require('./window/recovery.cjs')
const { bindUpdates } = require('./window/updates.cjs')

const features = [
  require('./window/picker.cjs'),
  require('./capture/inventory.cjs').bindInventory,
  require('./capture/microphone.cjs'),
  require('./capture/person.cjs').bindPerson,
  require('./capture/pointer.cjs').bindPointer,
  require('./readiness.cjs').bindReadiness,
  require('./usage.cjs').bindUsage,
  require('./window/shortcuts.cjs'),
  require('./window/chat.cjs'),
  require('./assistant/assistant.cjs'),
]

tune()
app.setPath('userData', moveSettings(app.getPath('appData'), app.getPath('userData')))
const log = createLog(app.getPath('userData'))
// A small fault outside the window must not end someone's stream.
process.on('uncaughtException', (error) => log.write('Fault', error?.stack || error))
process.on('unhandledRejection', (error) => log.write('Fault', error?.stack || error))

// Two copies would share settings, status and the saved destination.
if (!app.requestSingleInstanceLock()) app.exit(0)
else graphics.prepare(app.getPath('userData'), log)
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows()
  if (win?.isMinimized()) win.restore()
  win?.focus()
})
app.whenReady().then(async () => {
  const frame = createFrame()
  const win = new BrowserWindow({
    ...frame.options,
    // The packaged app has its icon inside Vopicast.exe.
    ...(app.isPackaged ? {} : { icon: path.join(__dirname, '..', 'assets', 'icon.ico') }),
    minWidth: 800,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // Only for YouTube's chat page. See window/chat.cjs.
      webviewTag: true,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  const bridge = createBridge(win)
  frame.bind(win, bridge)
  bindRecovery(win, bridge, bindOutput(win, bridge, log), log)
  bindUpdates(win, bridge, log)
  for (const bind of features) bind(win, bridge)
  await win.loadFile(path.join(__dirname, '..', 'Vopicast.html'))
})
app.on('window-all-closed', () => app.quit())
