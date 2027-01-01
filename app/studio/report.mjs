// What happened during one stream. It stays small however long the stream runs.
const MOST = 60
const FLOOR = -60
const QUIET = -20
const SILENT = -45
// Below this, viewers have to guess that a game makes sound at all.
const FAINT = -27
// The whole stream, in LUFS. Platforms turn loud streams down, but never a quiet one up.
const SOFT = -26
const levels = () => Array(1 - FLOOR).fill(0)
const slotOf = (db) => Math.round(Math.min(0, Math.max(FLOOR, db))) - FLOOR

// A report that was kept goes on when the window had to start again.
export function createReport(now, { quality, fps }, kept) {
  const data = kept ?? {
    running: true,
    ...{ began: now, ended: now, quality, fps, failed: '', moments: [], more: 0 },
    ...{ sent: 0, frames: 0, rate: 0, counted: 0, rated: 0, low: 0, shared: 0, dropped: 0 },
    mic: { on: 0, muted: 0, off: 0, volume: 0, levels: levels(), clipped: 0 },
    game: { on: 0, muted: 0, volume: 0, levels: levels() },
    // Everything viewers hear together, one count for each LUFS.
    loud: levels(),
    // Share of the processor and the graphics card in use, by every program together.
    pc: { read: 0, cpu: 0, busy: 0, cards: 0, gpu: 0, full: 0 },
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
    sample({ now, streams, fps, mbps, dropped: total, screen, mic, db, volume, ...more }) {
      const sending = streams.filter(({ phase }) => phase === 'Sending')
      data.ended = now
      for (const { slot, name, phase, health } of streams) {
        if (phase.startsWith('Reconnect')) {
          close('low-' + slot, now, 3)
          begin('lost-' + slot, now, { kind: 'lost', name })
        } else if (phase === 'Sending') {
          close('lost-' + slot, now)
          close('broke', now)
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
      const { game, gameDb, gameVolume, clipped, usage, loudness } = more
      if (Number.isFinite(loudness)) data.loud[slotOf(loudness)]++
      if (game === 'muted') data.game.muted++
      else if (game === 'on') {
        data.game.on++
        data.game.volume = gameVolume
        data.game.levels[slotOf(gameDb)]++
      }
      if (usage) {
        data.pc.read++
        data.pc.cpu += usage.cpu
        if (usage.cpu > 90) data.pc.busy++
        if (usage.gpu >= 0) {
          data.pc.cards++
          data.pc.gpu += usage.gpu
          if (usage.gpu > 95) data.pc.full++
        }
      }
      if (!mic) return
      data.mic[mic]++
      if (mic !== 'on') return
      data.mic.volume = volume
      data.mic.levels[slotOf(db)]++
      if (clipped) data.mic.clipped++
    },
    // The window stopped working. What viewers saw is on, standby or ended.
    broke: (viewers) => begin('broke', data.ended, { kind: 'broke', viewers }),
    // A copy that can be saved at any time.
    finish(now, failed = '') {
      for (const key of Object.keys(open)) close(key, now, key.startsWith('low') ? 3 : 0, false)
      data.ended = now
      data.running = false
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

// The loudness of the whole stream. Pauses are left out, as in the usual way to measure it.
export function loudnessOf(loud = []) {
  const mean = (from) => {
    let sum = 0,
      n = 0
    for (let i = Math.max(1, from - FLOOR); i < loud.length; i++) {
      sum += loud[i] * 10 ** ((i + FLOOR) / 10)
      n += loud[i]
    }
    return n >= 60 ? 10 * Math.log10(sum / n) : null
  }
  const all = mean(FLOOR)
  return all === null ? null : Math.round(mean(Math.ceil(all - 10)) ?? all)
}

// The volume that brings a voice to a comfortable level, in steps of ten.
function betterVolume({ volume }, level) {
  const wanted = Math.round((volume * 10 ** ((-14 - level) / 20)) / 10) * 10
  return Math.min(150, Math.max(wanted, volume + 10))
}
const clips = ({ on, clipped = 0 }) => clipped >= 5 && clipped > on * 0.02

// How well viewers hear the game. A quiet moment in a game is normal, so only its loud ones count.
function gameSound({ game }) {
  if (!game || game.on + game.muted < 30) return null
  if (game.muted > game.on) return { text: 'Muted', state: 'plain' }
  if (!game.volume) return { text: 'Volume at 0', state: 'plain' }
  const level = voiceLevel(game)
  if (level <= FLOOR) return { text: 'Silent', state: 'poor', level }
  if (level < FAINT) return { text: 'Hardly heard', state: 'poor', level }
  return { text: 'Clear', state: 'good', level }
}

// Things worth saying during the stream, while they can still be put right. Each has a volume that
// solves it. The caller says each one only once.
export function liveTips({ mic, game }) {
  const tips = []
  const sound = game.on >= 30 && gameSound({ game })
  if (sound?.text === 'Hardly heard' && game.volume < 50)
    tips.push({
      id: 'game',
      text: `Viewers can hardly hear your game. Its volume is ${game.volume}%.`,
      fix: { screen: 65 },
      label: 'Set to 65%',
    })
  if (mic.on >= 120) {
    const level = voiceLevel(mic)
    // Somebody who has not spoken yet is not quiet.
    if (level >= SILENT && level < QUIET && mic.volume < 150) {
      const better = betterVolume(mic, level)
      tips.push({
        id: 'mic',
        text: `Your voice is quiet for viewers. Your microphone is at ${mic.volume}%.`,
        fix: { mic: better },
        label: `Set to ${better}%`,
      })
    }
    if (clips(mic))
      tips.push({
        id: 'clip',
        text: 'Your microphone is too loud and crackles. Lower its level in Windows, or sit further away.',
      })
  }
  return tips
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

const stopped = {
  on: 'The Vopicast window stopped and restarted. Viewers kept seeing your stream',
  standby: 'The Vopicast window stopped and restarted. Viewers saw a standby picture',
  ended: 'The Vopicast window stopped, and your stream with it',
}
const tell = ({ kind, name, seconds, back, viewers }) =>
  kind === 'broke'
    ? stopped[viewers]
    : kind === 'lost'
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
    if (clips(mic)) return { text: 'Too loud', state: 'poor', level }
  }
  return mic.muted >= 60
    ? { text: `Muted for ${spell(mic.muted)}`, state: 'plain' }
    : { text: 'Clear', state: 'good' }
}

// What to change next time, the most important first.
function advise(data, mic, { lost, lowered, broke }) {
  const { quality, counted, frames, dropped, low, shared, pc = {} } = data
  const list = []
  const game = gameSound(data)
  if (broke.length)
    list.push(
      'Vopicast had a problem. Update your graphics driver. If it happens again, send us the problem log from Settings.',
    )
  if (mic.text === 'Muted') list.push('Your microphone was muted. Unmute it in the Audio mixer.')
  if (mic.text === 'Nearly silent')
    list.push(
      'Viewers could hardly hear you. Check in Settings that the right microphone is chosen.',
    )
  if (data.failed || lost.length)
    list.push(
      'Your connection dropped. A network cable is the surest fix; otherwise sit closer to your router.',
    )
  if (game?.text === 'Hardly heard')
    list.push(
      data.game.volume < 50
        ? `Viewers could hardly hear your game. Set Game and PC sound to about 65% in the Audio mixer; it was at ${data.game.volume}%.`
        : 'Viewers could hardly hear your game. Turn up the sound inside the game.',
    )
  const pressed = lowered.reduce((n, { seconds }) => n + seconds, 0)
  if (pressed > 30 && pressed > data.sent * 0.02)
    list.push(
      quality === '1080p60'
        ? 'Your internet could not always keep up. Choose 1080p · 30 fps.'
        : quality === '1080p30'
          ? 'Your internet could not always keep up. Choose 720p, which needs less.'
          : 'Your internet could not always keep up. Pause downloads on every device at home.',
    )
  if ((shared > 30 && low > shared * 0.1) || (counted > 30 && dropped > frames * 0.01))
    list.push(
      pc.read > 5 && pc.busy > pc.read * 0.2 && pc.full <= pc.cards * 0.2
        ? 'Your processor was too busy for a smooth picture. Close other programs, such as browser tabs, while you play.'
        : 'Your PC was too busy for a smooth picture. Limit the frame rate in your game’s settings.',
    )
  if (mic.text === 'Quiet')
    list.push(
      data.mic.volume < 150
        ? `Your voice was quiet. Set Microphone to about ${betterVolume(data.mic, mic.level)}% in the Audio mixer.`
        : 'Your voice was quiet. Move your microphone closer.',
    )
  const poor = [mic, game].some((sound) => sound?.state === 'poor')
  if (!poor && loudnessOf(data.loud) < SOFT && loudnessOf(data.loud) !== null)
    list.push(
      'Your stream was quieter than most. Turn up Microphone and Game and PC sound in the Audio mixer.',
    )
  if (mic.text === 'Too loud')
    list.push('Your microphone crackled. Lower its level in Windows, or sit a little further away.')
  if (counted > 30 && shared < counted / 2 && frames / counted < data.fps * 0.75)
    list.push('Your camera sent fewer pictures than planned. More light in the room usually helps.')
  return list.slice(0, 4)
}

// The numbers in words, for the window and for the copied text.
export function review(data) {
  const { began, ended, counted, frames, rated, rate, fps, failed, moments, more } = data
  const lost = moments.filter(({ kind }) => kind === 'lost')
  const lowered = moments.filter(({ kind }) => kind === 'lowered')
  const broke = moments.filter(({ kind }) => kind === 'broke')
  const mic = microphone(data)
  const advices = advise(data, mic, { lost, lowered, broke })
  const loudness = loudnessOf(data.loud)
  const [advice = ''] = advices
  const game = gameSound(data)
  const { pc = {} } = data
  const share = (sum, n) => Math.round(sum / n) + '%'
  const average = counted ? Math.round(frames / counted) : 0
  const good = !failed && !advice && !lost.length && !broke.length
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
      ...(game ? [{ name: 'Game sound', ...game }] : []),
      ...(loudness === null
        ? []
        : [
            loudness < SOFT
              ? { name: 'Overall sound', text: 'Quiet', state: 'poor' }
              : { name: 'Overall sound', text: 'Good', state: 'good' },
          ]),
      ...(counted ? [{ name: 'Skipped pictures', text: String(data.dropped) }] : []),
      ...(pc.read ? [{ name: 'Processor', text: share(pc.cpu, pc.read) }] : []),
      ...(pc.cards ? [{ name: 'Graphics card', text: share(pc.gpu, pc.cards) }] : []),
    ],
    moments: moments.map((moment) => ({
      at: timeOf(moment.at),
      text: tell(moment),
      kind: moment.kind,
    })),
    more,
    failed,
    advice,
    advices,
  }
}

export function asText(data) {
  const { title, began, facts, moments, more, failed, advices } = review(data)
  return [
    `Vopicast stream report · ${new Date(began).toLocaleString()}`,
    title + (failed ? `: ${failed}` : ''),
    ...facts.map(({ name, text }) => `${name}: ${text}`),
    `Quality: ${data.quality}`,
    ...(data.mic.on ? [`Voice level: ${voiceLevel(data.mic)} dB`] : []),
    ...(loudnessOf(data.loud) === null ? [] : [`Loudness: ${loudnessOf(data.loud)} LUFS`]),
    ...(moments.length ? moments.map(({ at, text }) => `${at} ${text}`) : ['No interruptions']),
    ...(more ? [`and ${more} more`] : []),
    ...advices.map((advice) => `Next time: ${advice}`),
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
