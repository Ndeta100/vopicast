// Explicitly opt in. Measure only levels in memory and never write or transmit audio.
const { spawn } = require('node:child_process')
const path = require('node:path')
if (process.env.REAL_DEVICES !== 'yes') {
  console.log('Skipped. Set REAL_DEVICES=yes for a three-second local default mic level check.')
  process.exit(0)
}
const child = spawn(path.join(__dirname, '../build/wasapi.exe'), [], {
  stdio: ['ignore', 'pipe', 'ignore'],
  windowsHide: true,
})
let frames = 0,
  power = 0,
  peak = 0,
  mismatches = 0
let rest = Buffer.alloc(0)
const timer = setTimeout(() => child.kill(), 3000)
child.stdout.on('data', (chunk) => {
  const pcm = rest.length ? Buffer.concat([rest, chunk]) : chunk
  let i = 0
  for (; i + 8 <= pcm.length && frames < 144000; i += 8) {
    const value = pcm.readFloatLE(i)
    if (pcm.readFloatLE(i + 4) !== value || !Number.isFinite(value)) mismatches++
    peak = Math.max(peak, Math.abs(value))
    power += value * value
    frames++
  }
  rest = Buffer.from(pcm.subarray(i))
  if (frames >= 144000) child.kill()
})
child.on('close', (code) => {
  clearTimeout(timer)
  const db = (v) => (v ? (20 * Math.log10(v)).toFixed(1) + ' dBFS' : 'silence')
  console.log({ frames, peak: db(peak), rms: db(Math.sqrt(power / frames)), mismatches, code })
  if (frames < 96000 || mismatches || !peak) process.exitCode = 1
})
