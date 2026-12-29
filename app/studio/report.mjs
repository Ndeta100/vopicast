// What happened during one stream. It stays small however long the stream runs.
const MOST = 60
const FLOOR = -60
const QUIET = -26
const SILENT = -45

export function createReport(now, { quality, fps }) {
  const data = {
    ...{ began: now, ended: now, quality, fps, failed: '', moments: [], more: 0 },
    ...{ sent: 0, frames: 0, rate: 0, counted: 0, rated: 0, low: 0, shared: 0, dropped: 0 },
    mic: { on: 0, muted: 0, off: 0, volume: 0, levels: Array(1 - FLOOR).fill(0) },
  }
  const open = {}
  let dropped = 0
  function close(key, now, shortest = 0, back = true) {
    const moment = open[key]
    if (!moment) return
    delete open[key]
    const seconds = Math.round((now - data.began) / 1000) - moment.at
    if (seconds < shortest) return
    if (data.moments.length < MOST) data.moments.push({ ...moment, seconds, back })
    else data.more++
  }
  const begin = (key, now, facts) =>
    (open[key] ??= { at: Math.round((now - data.began) / 1000), ...facts })

  return {
    // Once a second while live.
    sample({ now, streams, fps, mbps, dropped: total, screen, mic, db, volume }) {
      const sending = streams.filter(({ phase }) => phase === 'Sending')
      data.ended = now
      for (const { slot, name, phase, health } of streams) {
        if (phase.startsWith('Reconnect')) {
          close('low-' + slot, now, 3)
          begin('lost-' + slot, now, { kind: 'lost', name })
        } else if (phase === 'Sending') {
          close('lost-' + slot, now)
          if (health === 'good') close('low-' + slot, now, 3)
          else begin('low-' + slot, now, { kind: 'lowered', name })
        }
      }
      if (!sending.length) return
      data.sent++
      if (fps > 0) {
        data.counted++
        data.frames += fps
        if (screen) {
          data.shared++
          if (fps < data.fps * 0.75) data.low++
        }
      }
      if (+mbps > 0) {
        data.rated++
        data.rate += +mbps
      }
      if (total !== undefined) {
        // The count starts again with each new encoder.
        data.dropped += total >= dropped ? total - dropped : total
        dropped = total
      }
      if (!mic) return
      data.mic[mic]++
      if (mic !== 'on') return
      data.mic.volume = volume
      data.mic.levels[Math.round(Math.min(0, Math.max(FLOOR, db))) - FLOOR]++
    },
    // A copy that can be saved at any time.
    finish(now, failed = '') {
      for (const key of Object.keys(open)) close(key, now, key.startsWith('low') ? 3 : 0, false)
      data.ended = now
      data.failed = failed
      data.moments.sort((a, b) => a.at - b.at)
      return data
    },
    data: () => data,
  }
}

// The level the voice reaches when someone speaks. Most of a stream is silence, so the middle
// would say nothing.
export function voiceLevel({ on, levels }) {
  let left = Math.max(10, on * 0.02)
  for (let i = levels.length - 1; i >= 0; i--) if ((left -= levels[i]) <= 0) return i + FLOOR
  return FLOOR
}

export function spell(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor(seconds / 60) % 60
  if (h) return `${h} h ${m} min`
  if (m) return seconds % 60 && m < 5 ? `${m} min ${seconds % 60} s` : `${m} min`
  return `${seconds} s`
}
export function timeOf(seconds) {
  const two = (n) => String(n).padStart(2, '0')
  const h = Math.floor(seconds / 3600)
  const rest = `${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
  return h ? `${h}:${rest}` : rest
}

const tell = ({ kind, name, seconds, back }) =>
  kind === 'lost'
    ? `Connection to ${name} lost` + (back ? `, back after ${spell(seconds)}` : '')
    : `Quality lowered on ${name} for ${spell(seconds)} to keep it smooth`

function microphone({ mic }) {
  const talked = mic.on + mic.muted + mic.off
  if (!talked) return { text: 'Not used', state: 'plain' }
  if (mic.on < 5)
    return mic.muted > mic.off ? { text: 'Muted', state: 'poor' } : { text: 'Off', state: 'plain' }
  if (mic.on >= 60) {
    const level = voiceLevel(mic)
    if (level < SILENT) return { text: 'Nearly silent', state: 'poor', level }
    if (level < QUIET) return { text: 'Quiet', state: 'poor', level }
  }
  return mic.muted >= 60
    ? { text: `Muted for ${spell(mic.muted)}`, state: 'plain' }
    : { text: 'Clear', state: 'good' }
}

// One thing to change next time, the most important first.
function advise(data, mic, { lost, lowered }) {
  const { quality, counted, frames, dropped, low, shared } = data
  if (mic.text === 'Muted') return 'Your microphone was muted. Unmute it in the Audio mixer.'
  if (mic.text === 'Nearly silent')
    return 'Viewers could hardly hear you. Check in Settings that the right microphone is chosen.'
  if (data.failed || lost.length)
    return 'Your connection dropped. A network cable is the surest fix; otherwise sit closer to your router.'
  const pressed = lowered.reduce((n, { seconds }) => n + seconds, 0)
  if (pressed > 30 && pressed > data.sent * 0.02)
    return quality === '1080p60'
      ? 'Your internet could not always keep up. Choose 1080p · 30 fps.'
      : quality === '1080p30'
        ? 'Your internet could not always keep up. Choose 720p, which needs less.'
        : 'Your internet could not always keep up. Pause downloads on every device at home.'
  if ((shared > 30 && low > shared * 0.1) || (counted > 30 && dropped > frames * 0.01))
    return 'Your PC was too busy for a smooth picture. Limit the frame rate in your game’s settings.'
  if (mic.text === 'Quiet') {
    const { volume } = data.mic
    const wanted = Math.round((volume * 10 ** ((-14 - mic.level) / 20)) / 10) * 10
    return volume < 150
      ? `Your voice was quiet. Set Microphone to about ${Math.min(150, Math.max(wanted, volume + 10))}% in the Audio mixer.`
      : 'Your voice was quiet. Move your microphone closer.'
  }
  if (counted > 30 && shared < counted / 2 && frames / counted < data.fps * 0.75)
    return 'Your camera sent fewer pictures than planned. More light in the room usually helps.'
  return ''
}

// The numbers in words, for the window and for the copied text.
export function review(data) {
  const { began, ended, counted, frames, rated, rate, fps, failed, moments, more } = data
  const lost = moments.filter(({ kind }) => kind === 'lost')
  const lowered = moments.filter(({ kind }) => kind === 'lowered')
  const mic = microphone(data)
  const advice = advise(data, mic, { lost, lowered })
  const average = counted ? Math.round(frames / counted) : 0
  const good = !failed && !advice && !lost.length
  return {
    good,
    title: failed
      ? 'Your stream stopped by itself'
      : good
        ? 'Your stream went well'
        : 'How your stream went',
    began,
    facts: [
      { name: 'Live for', text: spell(Math.round((ended - began) / 1000)) },
      { name: 'Picture', text: average ? `${Math.min(average, fps)} of ${fps} fps` : '–' },
      { name: 'Upload', text: rated ? `${(rate / rated).toFixed(1)} Mbps` : '–' },
      { name: 'Microphone', ...mic },
    ],
    moments: moments.map((moment) => ({
      at: timeOf(moment.at),
      text: tell(moment),
      kind: moment.kind,
    })),
    more,
    failed,
    advice,
  }
}

export function asText(data) {
  const { title, began, facts, moments, more, failed, advice } = review(data)
  return [
    `Vopicast stream report · ${new Date(began).toLocaleString()}`,
    title + (failed ? `: ${failed}` : ''),
    ...facts.map(({ name, text }) => `${name}: ${text}`),
    `Quality: ${data.quality}`,
    ...(data.mic.on ? [`Voice level: ${voiceLevel(data.mic)} dB`] : []),
    `Skipped pictures: ${data.dropped}`,
    ...(moments.length ? moments.map(({ at, text }) => `${at} ${text}`) : ['No interruptions']),
    ...(more ? [`and ${more} more`] : []),
    ...(advice ? [`Next time: ${advice}`] : []),
  ].join('\n')
}

// Anything unreadable is treated as no report.
export function readReport(text) {
  try {
    const data = JSON.parse(text)
    review(data)
    asText(data)
    return data.sent > 0 ? data : null
  } catch {
    return null
  }
}
