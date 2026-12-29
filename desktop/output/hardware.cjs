const { execFile } = require('node:child_process')
const run = require('node:util').promisify(execFile)
const profiles = { '720p30': [30, 3500], '1080p30': [30, 5500], '1080p60': [60, 8000] }
const codecs = {
  h264_nvenc: ['-preset', 'p4', '-rc', 'cbr', '-tune', 'll'],
  h264_amf: ['-quality', 'balanced', '-rc', 'cbr'],
  h264_qsv: ['-preset', 'veryfast'],
  // Windows' own way in, which reaches the encoder of any maker when the direct ones do not open.
  h264_mf: ['-hw_encoding', '1', '-rate_control', 'cbr', '-scenario', 'live_streaming'],
  libx264: ['-preset', 'veryfast', '-tune', 'zerolatency', '-sc_threshold', '0'],
}
function flags(codec, quality, maxKbps) {
  const [fps, target] = profiles[quality]
  const kbps = maxKbps >= 1000 ? Math.min(target, maxKbps) : target
  return [
    ...(codec === 'h264_amf' ? card.amd : []),
    '-c:v',
    codec,
    ...codecs[codec],
    '-pix_fmt',
    // Intel's chips and the Windows route refuse the other one.
    codec === 'h264_qsv' || codec === 'h264_mf' ? 'nv12' : 'yuv420p',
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
// AMD's encoder only opens on an AMD card. Beside another maker's card it has to be pointed there.
const card = { amd: [] }
function aim(graphics) {
  const at = graphics.findIndex((name) => vendors.h264_amf.test(name))
  card.amd = at > 0 ? ['-init_hw_device', 'd3d11va=amd:' + at] : []
}
const probes = new Map()
const { snapshot } = require('../capture/inventory.cjs')
const vendors = {
  h264_nvenc: /nvidia|geforce|quadro/i,
  h264_qsv: /intel/i,
  h264_amf: /amd|radeon/i,
}
// NVIDIA cards without a video encoder, from the OBS project's list. Only used to try others first
// and to explain a failure. Every encoder still has to prove itself.
const WITHOUT_ENCODER =
  /\b(MX1[1359]0|MX2[35]0|MX450|T500|GT 1030|P500|P520|K620M|M500M|M520|8[34]0M|9[34]0MX?|920MX|945M|GT 705)\b/i
// Turns FFmpeg's complaint into a reason a person can act on.
function reasonFor(codec, text = '') {
  if (codec === 'h264_nvenc') {
    if (/required nvenc API version|minimum required Nvidia driver/i.test(text)) return 'driver'
    if (/Cannot load nv/i.test(text)) return 'missing'
    if (/No capable devices|unsupported device|OpenEncodeSessionEx failed/i.test(text))
      return 'none'
  }
  if (/Error creating a MFX session|DLL amfrt64|failed to open/i.test(text)) return 'missing'
  return 'failed'
}
let adapters
async function detect() {
  if (!adapters || Date.now() >= adapters.until) {
    adapters = {
      until: Date.now() + 60000,
      names: snapshot().then((info) => {
        aim(info?.graphics || [])
        return info?.graphics || []
      }),
    }
  }
  return adapters.names
}
function remember(key, promise) {
  const entry = { promise, until: Infinity }
  if (probes.size >= 32) probes.delete(probes.keys().next().value)
  probes.set(key, entry)
  promise.then((result) => {
    entry.until = Date.now() + (result.ok ? 600000 : 30000)
  })
  return promise
}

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
  } catch (error) {
    return { codec, ok: false, reason: reasonFor(codec, error.stderr) }
  }
}
function candidates(preferred, graphics = []) {
  const order = Object.keys(codecs).filter((key) => key !== 'libx264')
  if (preferred === 'cpu') return []
  const likely = (codec) => {
    const own = graphics.filter((name) => vendors[codec]?.test(name))
    if (!own.length) return codec === 'h264_mf' ? 1 : 0
    return own.every((name) => codec === 'h264_nvenc' && WITHOUT_ENCODER.test(name)) ? 0 : 2
  }
  order.sort((a, b) => likely(b) - likely(a))
  return order.includes(preferred)
    ? [preferred, ...order.filter((key) => key !== preferred)]
    : order
}
async function select(quality, preferred = 'auto') {
  if (preferred === 'cpu') return 'libx264'
  const graphics = await detect()
  for (const codec of candidates(preferred, graphics)) {
    const key = JSON.stringify([codec, quality, graphics])
    const cached = probes.get(key)
    const result = await (cached?.until > Date.now()
      ? cached.promise
      : remember(key, benchmark(quality, codec, 8)))
    if (result.ok) return codec
  }
  return 'libx264'
}
async function check(quality, preferred) {
  const results = []
  const graphics = await detect()
  for (const codec of [...candidates(preferred, graphics), 'libx264']) {
    const result = await benchmark(quality, codec)
    remember(JSON.stringify([codec, quality, graphics]), Promise.resolve(result))
    results.push(result)
    if (result.ok) break
  }
  return results
}
module.exports = { flags, select, benchmark, check, candidates, reasonFor, WITHOUT_ENCODER }
