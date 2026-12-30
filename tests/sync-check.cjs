// Measures sound against picture across a whole recording.
// By hand: node tests/sync-check.cjs recording.mp4 3600
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const POINTS = 13
const AT_ONCE = 4

function read(file, from, ...flags) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      require('ffmpeg-static'),
      ['-v', 'error', '-ss', String(from), '-t', '20', '-i', file, ...flags, '-'],
      { windowsHide: true },
    )
    const out = []
    child.stdout.on('data', (data) => out.push(data))
    child.stderr.on('data', (data) => console.error(data.toString()))
    child.once('close', (code) => (code ? reject(Error('decode')) : resolve(Buffer.concat(out))))
  })
}
// A flash and a tone start together every second. Returns how late the tone is on
// average, in ms.
async function offset(file, from) {
  const luma = await read(
    ...[file, from, '-vf', 'fps=120,scale=1:1', '-pix_fmt', 'gray', '-f', 'rawvideo'],
  )
  const pcm = await read(
    ...[file, from, '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '48000'],
    ...['-f', 's16le'],
  )
  const flashes = [],
    tones = []
  for (let i = 1; i < luma.length; i++)
    if (luma[i] > 128 && luma[i - 1] <= 128) flashes.push((i / 120) * 1000)
  let quiet = 0
  for (let i = 0; i < pcm.length >> 1; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) > 1500) {
      if (quiet > 9600) tones.push(i / 48)
      quiet = 0
    } else quiet++
  }
  const gaps = flashes
    .map((f) => tones.map((t) => t - f).sort((a, b) => Math.abs(a) - Math.abs(b))[0])
    .filter((gap) => Math.abs(gap) < 450)
    .sort((a, b) => a - b)
  assert(
    gaps.length >= 10,
    `At ${from}s matched ${gaps.length} events from ${flashes.length} flashes and ${tones.length} tones`,
  )
  return gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length
}

// One picture lasts 33 ms at 30 fps, so a single reading can move by that much without anything
// being wrong. Real drift shows as a trend over many readings.
function trend(times, values) {
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
  const [x, y] = [mean(times), mean(values)]
  const over = times.reduce((sum, t, i) => sum + (t - x) * (values[i] - y), 0)
  return over / times.reduce((sum, t) => sum + (t - x) ** 2, 0)
}

module.exports = async function checkSync(file, length) {
  const last = length - 25
  const times = Array.from({ length: POINTS }, (_, i) => 5 + ((last - 5) * i) / (POINTS - 1))
  const late = []
  for (let i = 0; i < POINTS; i += AT_ONCE)
    late.push(...(await Promise.all(times.slice(i, i + AT_ONCE).map((from) => offset(file, from)))))
  const drift = trend(times, late) * length
  console.log('Sound after picture, ms:', late.map(Math.round).join(' '))
  console.log('Drift over the whole recording, ms:', drift.toFixed(1))
  for (const gap of late) assert(gap > -40 && gap < 60, 'Out of sync by ' + gap)
  assert(Math.abs(drift) < 20, 'Sound drifted away from the picture')
}

if (require.main === module)
  module.exports(process.argv[2], Number(process.argv[3])).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
