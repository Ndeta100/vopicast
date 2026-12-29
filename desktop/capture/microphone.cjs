const path = require('node:path')
const { spawn } = require('node:child_process')

// Never let a slow renderer accumulate unbounded microphone history.
module.exports = function bindMic(win, bridge) {
  let active
  function stop() {
    const current = active
    active = null
    current?.child.kill()
    current?.finish('AbortError')
  }
  win.webContents.on('render-process-gone', stop)
  win.webContents.on('did-start-loading', stop)
  win.on('closed', stop)
  bridge.on('mic:stop', (id) => {
    if (active?.id === id) stop()
  })
  bridge.on('mic:ack', (id) => {
    if (active?.id === id && active.pending) active.pending--
  })
  bridge.handle('mic:start', (id, name = '') => {
    if (active || typeof id !== 'string' || id.length > 64) return 'NotReadableError'
    if (typeof name !== 'string' || name.length > 256) return 'NotFoundError'
    const child = spawn(
      path.join(__dirname, '../../build/wasapi.exe'),
      name ? ['--mic', name] : [],
      {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    )
    return new Promise((resolve) => {
      const timer = setTimeout(stop, 6000)
      const session = (active = {
        child,
        id,
        pending: 0,
        finish(error) {
          clearTimeout(timer)
          resolve(error)
        },
      })
      let rest = Buffer.alloc(0)
      child.stdout.on('data', (data) => {
        if (session !== active) return
        const packet = rest.length ? Buffer.concat([rest, data]) : data
        const end = packet.length - (packet.length % 8)
        rest = packet.subarray(end)
        if (!end || session.pending >= 10) return
        session.finish(null)
        session.pending++
        bridge.send('mic:audio', { id, bytes: new Uint8Array(packet.subarray(0, end)) })
      })
      child.once('error', () => session.finish('NotReadableError'))
      child.once('close', (code) => {
        if (session !== active) return
        active = null
        session.finish(
          code === 2 ? 'NotAllowedError' : code === 3 ? 'NotFoundError' : 'NotReadableError',
        )
        bridge.send('mic:lost', id)
      })
    })
  })
}
