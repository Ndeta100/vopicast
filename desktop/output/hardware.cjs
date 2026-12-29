const { execFile } = require('node:child_process')
const run = require('node:util').promisify(execFile)
const profiles = { '720p30': [30, 3500], '1080p30': [30, 5500], '1080p60': [60, 8000] }
const codecs = {
  h264_nvenc: ['-preset', 'p4', '-rc', 'cbr', '-tune', 'll'],
  h264_amf: ['-quality', 'balanced', '-rc', 'cbr'],
  h264_qsv: ['-preset', 'veryfast'],
  libx264: ['-preset', 'veryfast', '-tune', 'zerolatency', '-sc_threshold', '0'],
}
function flags(codec, quality, maxKbps) {
  const [fps, target] = profiles[quality]
  const kbps = maxKbps >= 1000 ? Math.min(target, maxKbps) : target
  return [
    '-c:v',
    codec,
    ...codecs[codec],
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(fps),
    '-g',
    String(fps * 2),
    '-b:v',
    kbps + 'k',
    '-maxrate',
    kbps + 'k',
    '-bufsize',
    kbps * 2 + 'k',
  ]
}
const probes = new Map()
async function benchmark(quality, codec, frames = 120) {
  if (!Object.hasOwn(profiles, quality) || !Object.hasOwn(codecs, codec))
    throw Error('Unsupported preset')
  const size = quality.startsWith('720') ? '1280x720' : '1920x1080'
  const fps = profiles[quality][0]
  const start = performance.now()
  try {
    await run(
      require('ffmpeg-static'),
      [
        '-nostdin',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=' + size + ':rate=' + fps,
        '-frames:v',
        String(frames),
        ...flags(codec, quality),
        '-f',
        'null',
        '-',
      ],
      { windowsHide: true, timeout: frames > 8 ? 12000 : 4500 },
    )
    return {
      codec,
      ok: true,
      fps: Math.round((1000 * frames) / (performance.now() - start)),
      frames,
    }
  } catch {
    return { codec, ok: false }
  }
}
function candidates(preferred) {
  const order = Object.keys(codecs).filter((key) => key !== 'libx264')
  if (preferred === 'cpu') return []
  return order.includes(preferred)
    ? [preferred, ...order.filter((key) => key !== preferred)]
    : order
}
async function select(quality, preferred = 'auto') {
  for (const codec of candidates(preferred)) {
    const key = codec + quality
    if (!probes.has(key)) probes.set(key, benchmark(quality, codec, 8))
    if ((await probes.get(key)).ok) return codec
  }
  return 'libx264'
}
async function check(quality, preferred) {
  const results = []
  for (const codec of [...candidates(preferred), 'libx264']) {
    const result = await benchmark(quality, codec)
    probes.set(codec + quality, Promise.resolve(result))
    results.push(result)
    if (result.ok) break
  }
  return results
}
module.exports = { flags, select, benchmark, check, candidates }
