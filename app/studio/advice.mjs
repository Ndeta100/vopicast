import { profiles } from './options.mjs'

// Turns measurements into plain advice. Everything here is decided from what was really tested on
// this PC, never from the name of a part alone.
const GB = 1024 ** 3
const makers = {
  h264_nvenc: 'NVIDIA NVENC',
  h264_qsv: 'Intel Quick Sync',
  h264_amf: 'AMD',
  h264_mf: 'Windows',
}
// Real scenes and games need the graphics card too, so a test has to be well faster than the stream.
const ROOM = 1.8
const order = ['1080p60', '1080p30', '720p30']
const fpsOf = (quality) => profiles[quality][1]
const mbpsOf = (quality) => profiles[quality][2]

const row = (id, state, title, text, fix) => ({ id, state, title, text, ...(fix ? { fix } : {}) })

function graphicsRow({ system, window }) {
  const cards = system?.cards || []
  const used = cards.find((card) => card.used) || cards[0]
  const name = used?.name || 'This PC'
  const working = cards.filter((card) => card.probe)
  if (window && Object.values(window).some(Boolean))
    return row('graphics', 'good', 'Video encoding', `${name} encodes your video.`)
  if (working.length && !working.includes(used))
    return row(
      'graphics',
      'warn',
      'Video encoding',
      `${used.name} cannot encode video, but ${working[0].name} can. Close and open Vopicast once, and it switches by itself.`,
    )
  const nvidia = system?.encoders?.find(({ codec }) => codec === 'h264_nvenc')
  const found = system?.encoders?.find(({ ok, codec }) => ok && codec !== 'libx264')
  if (found)
    return row(
      'graphics',
      'warn',
      'Video encoding',
      `${makers[found.codec]} encoding works, but only in a slower way. Update your graphics driver for the best result.`,
    )
  if (nvidia?.reason === 'driver')
    return row(
      'graphics',
      'bad',
      'Video encoding',
      'Your NVIDIA driver is too old for video encoding. Update it, then check again.',
    )
  const without = cards.find((card) => card.without)
  if (without)
    return row(
      'graphics',
      'warn',
      'Video encoding',
      `${without.name} has no video encoder. ${
        cards.length > 1
          ? 'Update the driver of your other graphics chip.'
          : 'If this PC also has Intel or AMD graphics, switch it on in the BIOS and install its driver.'
      } Until then the processor does the work.`,
    )
  return row(
    'graphics',
    'warn',
    'Video encoding',
    cards.length
      ? `${name} did not pass the encoding test. Update its driver. Until then the processor does the work.`
      : 'No graphics card with a video encoder was found, so the processor does the work.',
  )
}

// The best quality that every measured limit allows.
export function chooseQuality({ system, window, upload }) {
  const fits = order.filter((quality) => {
    if (upload && upload < mbpsOf(quality) * 1.4) return false
    if (window?.[quality]) return window[quality] >= fpsOf(quality) * ROOM
    const software = system?.encoders?.find(({ ok }) => ok)
    // Without the fast way, stay modest, whatever the short test says.
    if (quality !== '720p30')
      return quality === '1080p30' && software?.fps >= 150 && system.cores >= 8 && !window
    return true
  })
  return fits[0] || '720p30'
}
export const voiceAdvice = ({ noise, speech }) => {
  const gap = speech - noise
  if (speech < -60)
    return row(
      'mic',
      'bad',
      'Microphone',
      'No sound came in. Check the mute switch and the chosen microphone.',
    )
  if (speech > -3)
    return row(
      'mic',
      'warn',
      'Microphone',
      'Your voice is so loud that it distorts. Lower the microphone level in Windows.',
    )
  if (speech < -42)
    return row(
      'mic',
      'warn',
      'Microphone',
      'Your voice is very quiet. Move closer, or raise the microphone level in Windows.',
    )
  if (noise > -45 && gap < 25)
    return row(
      'mic',
      'warn',
      'Microphone',
      'Your room is noisy. AI noise suppression takes most of it out.',
      { aiNoise: true, voice: true },
    )
  return row(
    'mic',
    'good',
    'Microphone',
    gap >= 35 ? 'Clear voice and a quiet room.' : 'Your voice comes through well.',
  )
}

export function advise(facts) {
  const { system, window, camera, mic, upload, wanted } = facts
  const quality = chooseQuality(facts)
  const rows = []
  if (system !== undefined || window) rows.push(graphicsRow(facts))
  if (mic) rows.push(mic.error ? row('mic', 'bad', 'Microphone', mic.error) : voiceAdvice(mic))
  if (camera)
    rows.push(
      camera.error
        ? row('camera', 'warn', 'Camera', camera.error)
        : camera.fps < 20
          ? row(
              'camera',
              'warn',
              'Camera',
              `Only ${Math.round(camera.fps)} pictures a second. More light in the room usually helps.`,
            )
          : row(
              'camera',
              'good',
              'Camera',
              `${camera.width} × ${camera.height}, ${Math.round(camera.fps)} pictures a second.`,
            ),
    )
  if (system) {
    const { memory, disk, battery, busy, cores } = system
    if (memory)
      rows.push(
        memory.free < 1.5 * GB
          ? row(
              'memory',
              'warn',
              'Memory',
              `Only ${(memory.free / GB).toFixed(1)} GB is free. Close browser tabs and apps you do not need.`,
            )
          : row(
              'memory',
              'good',
              'Memory',
              `${Math.round(memory.free / GB)} of ${Math.round(memory.total / GB)} GB is free.`,
            ),
      )
    if (busy !== null && busy !== undefined)
      rows.push(
        busy > 0.6
          ? row(
              'processor',
              'warn',
              'Processor',
              `Other programs already use ${Math.round(busy * 100)}%. Close what you do not need.`,
            )
          : row(
              'processor',
              'good',
              'Processor',
              `${cores} threads, ${Math.round(busy * 100)}% in use.`,
            ),
      )
    if (disk !== null && disk !== undefined) {
      const hours =
        disk / ((quality === '720p30' ? 6 : quality === '1080p60' ? 16 : 10) * 125000 * 3600)
      rows.push(
        hours < 3
          ? row(
              'disk',
              hours < 0.5 ? 'bad' : 'warn',
              'Recording space',
              `Room for about ${hours < 1 ? Math.round(hours * 60) + ' minutes' : Math.round(hours) + ' hours'} of recording. Free some space.`,
            )
          : row(
              'disk',
              'good',
              'Recording space',
              `Room for about ${hours > 100 ? 'more than 100' : Math.round(hours)} hours.`,
            ),
      )
    }
    if (battery)
      rows.push(
        row(
          'power',
          'warn',
          'Power',
          'This laptop runs on its battery, which slows it down. Plug it in.',
        ),
      )
  }
  if (upload !== undefined)
    rows.push(
      !upload
        ? row('upload', 'warn', 'Internet', 'The upload test got no answer. Check your connection.')
        : upload < mbpsOf('720p30') * 1.4
          ? row(
              'upload',
              'bad',
              'Internet',
              `Your upload is ${upload.toFixed(1)} Mbps. Streams need at least 5. Use a cable or pause other uploads.`,
            )
          : row(
              'upload',
              'good',
              'Internet',
              `Your upload is ${upload < 10 ? upload.toFixed(1) : Math.round(upload)} Mbps, enough for ${quality}.`,
            ),
    )
  const changes = Object.assign(
    {},
    ...rows.map(({ fix }) => fix),
    wanted === quality ? {} : { quality },
  )
  const states = rows.map(({ state }) => state)
  return {
    rows,
    quality,
    changes,
    state: states.includes('bad') ? 'bad' : states.includes('warn') ? 'warn' : 'good',
  }
}
