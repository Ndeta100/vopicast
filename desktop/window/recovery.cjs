const { app, dialog } = require('electron')

const RECENT = 5 * 60000

// When the window breaks, save the recording, start the window again and say what happened.
module.exports = function bindRecovery(win, bridge, output, log) {
  const contents = win.webContents
  let lost = null
  let busy = false
  let restarts = []

  async function restart(kind, reason) {
    if (busy || win.isDestroyed()) return
    busy = true
    const was = output.active()
    log.write(kind, `${reason} (live: ${was.live}, recording: ${was.record})`)
    was.hold = await output.recover()
    if (win.isDestroyed()) return
    restarts = [...restarts.filter((time) => Date.now() - time < RECENT), Date.now()]
    if (restarts.length > 3) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'error',
        message: 'Vopicast keeps having the same problem.',
        detail: `Restarting your PC or updating the graphics driver often helps.\n\nDetails are in ${log.file}`,
        buttons: ['Try again', 'Close Vopicast'],
      })
      if (response) return win.destroy()
      restarts = []
    }
    lost = was
    contents.once('did-finish-load', () => (busy = false))
    contents.reload()
  }

  contents.on('render-process-gone', (_, { reason, exitCode }) =>
    restart('The window stopped', `${reason} ${exitCode}`),
  )
  // The window noticed a fault itself and cannot continue.
  bridge.on('studio:failed', (text) => restart('The window failed', text))
  bridge.on('studio:problem', (text) => log.write('Problem', text))
  bridge.handle('studio:recovered', () => {
    const was = lost
    lost = null
    return was
  })
  win.on('unresponsive', async () => {
    log.write('The window stopped answering')
    const waiting = new AbortController()
    win.once('responsive', () => waiting.abort())
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      message: 'Vopicast is not answering.',
      buttons: ['Wait', 'Start again'],
      cancelId: 0,
      signal: waiting.signal,
    })
    if (response && !win.isDestroyed()) contents.forcefullyCrashRenderer()
  })
  const helper = (_, { type, reason, exitCode }) => {
    if (reason !== 'clean-exit') log.write('A helper stopped', `${type} ${reason} ${exitCode}`)
  }
  app.on('child-process-gone', helper)
}
