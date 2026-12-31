// How busy this PC is during a stream, for the report afterwards. Nothing leaves the PC.
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

// Nobody asks any more once a stream has ended, so the helper goes away by itself.
const IDLE = 45000
const PROGRAM = path
  .join(__dirname, '..', 'build', 'screen-helper.exe')
  .replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)

const read = () =>
  os.cpus().reduce(
    ({ idle, all }, { times }) => ({
      idle: idle + times.idle,
      all: all + Object.values(times).reduce((a, b) => a + b),
    }),
    { idle: 0, all: 0 },
  )

function createUsage(program = PROGRAM, start = spawn) {
  let before = null,
    helper = null,
    broken = false,
    timer = null
  function stop() {
    clearTimeout(timer)
    helper?.stdin.end()
    helper = null
    before = null
  }
  function open() {
    if (helper || broken || !fs.existsSync(program)) return helper
    const mine = (helper = start(program, ['usage'], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    }))
    mine.answer = null
    mine.stdin.on('error', () => {})
    mine.stdout.on('data', (data) => mine.answer?.(parseFloat(data)))
    const gone = () => {
      if (helper !== mine) return
      // Without it, the report leaves the graphics card out.
      broken = true
      helper = null
      mine.answer?.(-1)
    }
    mine.once('error', gone)
    mine.once('close', gone)
    return mine
  }
  const card = () =>
    new Promise((resolve) => {
      const mine = open()
      if (!mine) return resolve(-1)
      const late = setTimeout(() => resolve(-1), 3000)
      mine.answer = (value) => {
        clearTimeout(late)
        resolve(Number.isFinite(value) ? value : -1)
      }
      mine.stdin.write('\n')
    })
  return {
    // The use since the last question. The first one only starts the count.
    async now() {
      clearTimeout(timer)
      timer = setTimeout(stop, IDLE)
      timer.unref?.()
      const [first, next] = [before, read()]
      before = next
      const gpu = await card()
      if (!first || next.all <= first.all) return null
      const cpu = 100 * (1 - (next.idle - first.idle) / (next.all - first.all))
      return { cpu: Math.min(100, Math.max(0, cpu)), gpu }
    },
    stop,
  }
}

module.exports = {
  createUsage,
  bindUsage(win, bridge) {
    const usage = createUsage()
    bridge.handle('studio:usage', () => usage.now())
    win.on('closed', usage.stop)
  },
}
