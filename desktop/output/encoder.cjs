const fs = require('node:fs/promises')
const run = require('node:util').promisify(require('node:child_process').execFile)
const { flags } = require('./hardware.cjs')
function destination(server, key) {
  if (
    typeof server !== 'string' ||
    !/^rtmps?:\/\/[^\s?#]+$/i.test(server) ||
    typeof key !== 'string' ||
    !key.trim() ||
    /[\s#]/.test(key)
  )
    throw Error('Invalid destination')
  const url = new URL(server)
  if (!url.hostname || url.username || url.password) throw Error('Invalid server')
  return server.replace(/\/+$/, '') + '/' + key
}
// Video and sound arrive finished. FFmpeg only packages them, which costs almost nothing.
const packaged = [
  '-hide_banner',
  '-loglevel',
  'error',
  '-progress',
  'pipe:1',
  '-stats_period',
  '0.5',
  '-probesize',
  '500000',
  '-analyzeduration',
  '500000',
  '-f',
  'flv',
  '-i',
  'pipe:0',
  '-c',
  'copy',
]
const titles = (names) =>
  names.flatMap((name, i) => [
    `-metadata:s:a:${i}`,
    'handler_name=' + name,
    `-disposition:a:${i}`,
    i ? '0' : 'default',
  ])
// Fragments keep the recording playable even if the PC loses power.
// delay_moov preserves the small start offset between picture and sound.
// Several sound tracks arrive as Matroska, with the names shown by editing programs.
const recordArgs = (file, stems) => [
  ...(stems ? packaged.map((word) => (word === 'flv' ? 'matroska' : word)) : packaged),
  ...(stems ? ['-map', '0', ...titles(['Everything', ...stems])] : []),
  '-movflags',
  '+frag_keyframe+empty_moov+delay_moov+default_base_moof',
  '-f',
  'mp4',
  '-y',
  file,
]
// Add a normal index so every player can seek. The original stays if anything goes wrong.
async function indexRecording(file, limit = 6e9) {
  const temporary = file + '.tmp'
  try {
    if ((await fs.stat(file)).size > limit) return false
    const flags = [
      '-map',
      '0',
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      '-y',
      temporary,
    ]
    await run(require('ffmpeg-static'), ['-nostdin', '-loglevel', 'error', '-i', file, ...flags], {
      windowsHide: true,
    })
    await fs.rename(temporary, file)
    return true
  } catch {
    await fs.rm(temporary, { force: true }).catch(() => {})
    return false
  }
}
function args({ server, key, quality, maxKbps }, codec = 'libx264') {
  if (codec === 'copy')
    return [...packaged, '-flvflags', 'no_duration_filesize', '-f', 'flv', destination(server, key)]
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-progress',
    'pipe:1',
    '-f',
    'webm',
    '-i',
    'pipe:0',
    ...flags(codec, quality, maxKbps),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-f',
    'flv',
    destination(server, key),
  ]
}
module.exports = { args, destination, recordArgs, indexRecording }
