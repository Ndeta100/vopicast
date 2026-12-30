const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { PassThrough } = require('node:stream')
const shared = require('../capture/shared.cjs')
const graphics = require('../graphics.cjs')

const program = path.join(__dirname, '..', '..', 'build', 'broadcaster.exe')
const MOST = 1920 * 1080

const number = (value, least, most) =>
  typeof value === 'number' && value >= least && value <= most ? value : null
// Names travel in lines, so they must not contain one.
const plain = (value) =>
  typeof value === 'string' && value.length <= 256 && !/[\r\n\0]/.test(value) ? value : ''

// Turns what the window says about its scene into instructions. Anything odd is left out.
function instructions(facts, { picture, program }) {
  const lines = []
  const place = ({ x, y, w, h } = {}) => {
    const all = [x, y, w, h].map((value) => number(value, -50, 50))
    return all.includes(null) || !all[2] || !all[3] ? null : all.map((n) => n.toFixed(6)).join(' ')
  }
  const screen = place(facts.place?.screen)
  const camera = place(facts.place?.camera)
  lines.push(facts.screen && screen && picture ? 'screen ' + picture.join(' ') : 'screen none')
  if (screen) lines.push('place screen ' + screen)
  if (camera && plain(facts.camera)) {
    lines.push('camera ' + plain(facts.camera))
    const { contrast, colour, warmth, tint } = facts.look ?? {}
    const look = [
      number(facts.light, 0, 2) ?? 0,
      number(contrast, 0, 3) ?? 1,
      number(colour, 0, 3) ?? 1,
      number(warmth, -1, 1) ?? 0,
      number(tint, -1, 1) ?? 0,
    ]
    lines.push(`place camera ${camera} ${look.map((n) => n.toFixed(3)).join(' ')}`)
  }
  const mic = number(facts.mic?.gain, 0.001, 2)
  if (mic && typeof facts.mic.name === 'string') {
    // An empty name is the Windows default. A name that cannot be passed on opens nothing.
    const name = plain(facts.mic.name)
    if (name || !facts.mic.name) lines.push(`mic ${mic.toFixed(3)} ${name}`.trimEnd())
  }
  const sound = number(facts.sound?.gain, 0.001, 2)
  if (sound && facts.sound.all) lines.push(`sound ${sound.toFixed(3)} 0`)
  // Only that program. Without one, nothing: everything else on the PC is private.
  else if (sound && program > 0) lines.push(`sound ${(sound * 0.6).toFixed(3)} ${program}`)
  lines.push('duck ' + (facts.duck ? 1 : 0))
  return lines
}

// The network publisher owns the pace. The recording may lag briefly while the
// previous file is finalized. Stop only that branch if its consumer stalls.
function recordingBranch(source, limit = 32 * 1024 * 1024) {
  const copy = new PassThrough()
  function forward(data) {
    if (copy.destroyed || !copy.writable) return
    if (copy.readableLength + copy.writableLength + data.length > limit) {
      copy.destroy()
      copy.emit('overflow')
      return
    }
    // Its own bytes: the live side writes new times into the ones it was given.
    copy.write(Buffer.from(data))
  }
  source.on('data', forward)
  copy.once('close', () => source.off('data', forward))
  return copy
}

// Starts broadcaster.exe beside a stream. It opens nothing until the window fails. Then it takes over
// the same connection with the real screen, camera, microphone and game sound.
function createBroadcaster(log) {
  let child = null,
    ready = '',
    facts = null,
    air = null

  function send(...parts) {
    if (!child?.stdin.writable) return
    for (const part of parts) child.stdin.write(part)
  }
  function stop() {
    const old = child
    child = air = null
    ready = ''
    if (!old) return
    old.stdin.end('stop\n')
    const timer = setTimeout(() => old.kill(), 3000)
    old.once('close', () => clearTimeout(timer))
  }
  function start({ width, height, fps, kbps }, told) {
    stop()
    facts = null
    if (process.platform !== 'win32' || !fs.existsSync(program)) return false
    const mine = spawn(program, [graphics.current()].filter(Boolean), {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    child = mine
    let rest = ''
    mine.stdin.on('error', () => {})
    mine.stderr.on('data', (data) => {
      const lines = (rest + data).split('\n')
      rest = lines.pop()
      for (const line of lines) {
        const [kind] = line.split(' ', 1)
        if (kind === 'ready' && child === mine) {
          ready = line.slice(6)
          told(ready)
        } else if (kind === 'stats') mine.stats = line.slice(6).split(' ').map(Number)
        else if (kind !== 'ready') log.write('Broadcaster', line)
      }
    })
    mine.once('error', () => mine.emit('close', 1))
    mine.once('close', (code) => {
      if (child !== mine) return
      const lost = air?.lost
      child = air = null
      ready = ''
      log.write('Broadcaster', 'ended ' + code)
      lost?.()
    })
    send(`format ${width} ${height} ${fps} ${Math.round(kbps)}\n`, 'test\n')
    return true
  }
  return {
    start,
    stop,
    ready: () => !!ready && !!facts,
    onAir: () => !!air,
    stats: () => (air ? child?.stats : null),
    describe(value) {
      if (child && !air && value && typeof value === 'object') facts = value
    },
    // The finished scene, with openings where the live screen and camera show through.
    layers({ base, hole } = {}) {
      if (!child || air || !(base instanceof ArrayBuffer) || !(hole instanceof ArrayBuffer)) return
      if (base.byteLength > MOST * 4 || hole.byteLength > MOST) return
      send(`layers ${base.byteLength} ${hole.byteLength}\n`, Buffer.from(base), Buffer.from(hole))
    },
    // Runs in one go, before anyone else reacts to the broken window and forgets what was shared.
    takeOver(timeline, lost) {
      if (!ready || !facts || air) return null
      const lines = instructions(facts, shared)
      timeline.switchSource()
      const mine = child
      air = { lost }
      const copy = recordingBranch(mine.stdout)
      mine.stdout.pipe(timeline, { end: false })
      send([...lines, 'go'].join('\n') + '\n')
      return {
        copy,
        stop() {
          mine.stdout.unpipe(timeline)
          copy.end()
          if (child === mine) stop()
          timeline.switchSource()
        },
      }
    },
  }
}
module.exports = { createBroadcaster, instructions, recordingBranch }
