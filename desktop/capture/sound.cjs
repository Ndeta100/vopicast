const { spawn } = require('node:child_process')
const fs = require('node:fs')
const shared = require('./shared.cjs')

const RATE = 48000
const CHUNK = (RATE / 50) * 8

// The sound of only the shared app or the running game. Everything else on the PC stays private.
module.exports = function createSound(program, bridge) {
  let target = null, // What is shared: { app, name } or a whole screen with { game, name }
    wanted = false,
    child = null,
    hears = 0,
    tries = 0
  const tell = (state) => bridge.send('capture:sound-state', { state, name: target?.name || '' })

  function stop() {
    const old = child
    child = null
    hears = 0
    old?.stdin.end()
  }
  function listen() {
    if (!wanted) return
    const id = target?.id || 0
    if (!id) {
      stop()
      return tell('waiting')
    }
    if (child && hears === id) return tell('on')
    stop()
    hears = id
    const mine = (child = spawn(program, ['sound', String(id)], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    }))
    let rest = Buffer.alloc(0)
    const began = Date.now()
    mine.stdin.on('error', () => {})
    mine.stdout.on('data', (data) => {
      if (child !== mine) return
      rest = rest.length ? Buffer.concat([rest, data]) : data
      const whole = rest.length - (rest.length % 8)
      if (whole < CHUNK) return
      bridge.send('capture:sound', new Uint8Array(rest.subarray(0, whole)))
      rest = Buffer.from(rest.subarray(whole))
    })
    mine.once('error', () => mine.emit('close', 1))
    mine.once('close', () => {
      if (child !== mine) return
      child = null
      hears = 0
      if (Date.now() - began > 20000) tries = 0
      if (tries++ < 3) setTimeout(() => wanted && !child && listen(), 500)
      else tell('failed')
    })
    tell('on')
  }
  bridge.handle('capture:sound-start', () => {
    if (process.platform !== 'win32' || !fs.existsSync(program)) return false
    wanted = true
    tries = 0
    listen()
    return true
  })
  bridge.on('capture:sound-stop', () => {
    wanted = false
    stop()
  })
  return {
    // Called when something is shared, when its program is known, and when a game opens or closes.
    aim(next) {
      target = next
      shared.program = next?.id || 0
      listen()
    },
    stop() {
      wanted = false
      target = null
      shared.program = 0
      stop()
    },
  }
}
