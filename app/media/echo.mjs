// Watching your own stream aloud sends it back into the microphone, louder on every round.
// The sign is easy to recognise: what a source hears now is what went out a few seconds ago.
// Loudness alone goes flat once an echo builds up, so eight pitch bands are compared.
export const STEP = 50
export const EDGES = [150, 300, 500, 800, 1200, 1800, 2700, 4000, 6000]
const BANDS = EDGES.length - 1
const WINDOW = 120 // 6 s of sound is compared
const SHORTEST = 30 // Platforms are at least 1.5 s behind
const LONGEST = 900 // and rarely more than 45 s
const ALIKE = 0.66 // Talking stays well below, a growing echo soon passes it
const TIMES = 5
const NEAR = 10 // Speakers reach the mic within half a second
const QUIET = -75

// The average level of each band, in dB.
export function bandsOf(spectrum, rate) {
  const width = rate / 2 / spectrum.length
  const levels = EDGES.slice(1).map((end, i) => {
    let sum = 0,
      count = 0
    for (let n = Math.ceil(EDGES[i] / width); n < end / width; n++, count++) sum += spectrum[n]
    return Math.max(QUIET, sum / count)
  })
  return colour(levels)
}
// Volume says little: every sound has pauses, and automatic gain changes it. Keep only which
// pitches stand out.
export function colour(levels) {
  const mean = levels.reduce((sum, level) => sum + level, 0) / levels.length
  return levels.map((level) => level - mean)
}

// Takes the average of each band away, so only the changes are compared.
function shape(list, from) {
  const flat = new Float32Array(WINDOW * BANDS)
  let power = 0
  for (let b = 0; b < BANDS; b++) {
    let mean = 0
    for (let i = 0; i < WINDOW; i++) mean += list[from + i][b]
    mean /= WINDOW
    for (let i = 0; i < WINDOW; i++) {
      const value = list[from + i][b] - mean
      flat[i * BANDS + b] = value
      power += value * value
    }
  }
  return { flat, power }
}
function likeness(now, list, from) {
  let both = 0,
    power = 0
  for (let b = 0; b < BANDS; b++) {
    let sum = 0,
      squares = 0
    for (let i = 0; i < WINDOW; i++) {
      const value = list[from + i][b]
      sum += value
      squares += value * value
      both += value * now.flat[i * BANDS + b]
    }
    power += squares - (sum * sum) / WINDOW
  }
  // Steady sound, such as a fan, looks like everything and proves nothing.
  const least = WINDOW * BANDS * 6
  return now.power < least || power < least ? 0 : both / Math.sqrt(now.power * power)
}

// A repeating beep can line up with a delayed copy by chance. Require some
// broadband sound before muting. Include adjacent FFT bins for window leakage.
export function broadband(spectrum, rate) {
  const width = rate / 2 / spectrum.length
  const start = Math.ceil(EDGES[0] / width)
  const end = Math.min(spectrum.length, Math.ceil(EDGES.at(-1) / width))
  let peak = start
  let total = 0
  for (let i = start; i < end; i++) {
    if (spectrum[i] > spectrum[peak]) peak = i
    total += 10 ** (spectrum[i] / 10)
  }
  if (spectrum[peak] < QUIET) return false
  let tone = 0
  for (let i = Math.max(start, peak - 2); i < Math.min(end, peak + 3); i++)
    tone += 10 ** (spectrum[i] / 10)
  return tone < total * 0.9
}

// Feed it the bands heard and the bands sent every STEP ms. Returns true once when it is a loop.
// With game sound on, also give what the PC plays: crowds in games sing the same chant again and
// again, and a mic near the speakers would seem to hear the stream of half a minute ago.
export function createEchoGuard() {
  let heard = [],
    evidence = [],
    sent = [],
    playing = [],
    count = 0,
    seen = 0,
    lag = 0
  function fromSpeakers(latest, best) {
    for (let from = playing.length - WINDOW; from >= 0; from--)
      if (likeness(latest, playing, from) > best * 0.6) return true
    return false
  }
  return function hear(now, out, pc, diverse = true) {
    evidence.push(diverse)
    if (evidence.length > WINDOW) evidence.shift()
    if (pc) playing.push(pc)
    else playing = []
    if (playing.length > WINDOW + NEAR) playing.shift()
    heard.push(now)
    sent.push(out)
    if (heard.length > WINDOW) heard.shift()
    if (sent.length > LONGEST + WINDOW) sent.shift()
    if (++count % 10 || heard.length < WINDOW) return false
    // Half a second in the last six. Isolated clicks at tone boundaries do not count.
    if (evidence.filter(Boolean).length < 500 / STEP) {
      seen = 0
      return false
    }
    const latest = shape(heard, 0)
    let best = 0,
      found = 0,
      early = 0
    for (let late = 6; late + WINDOW <= sent.length; late++) {
      const like = likeness(latest, sent, sent.length - WINDOW - late)
      if (late < SHORTEST) early = Math.max(early, like)
      else if (like > best) {
        best = like
        found = late
      }
    }
    // Music repeats itself at every beat, so it also resembles the last second. A loop does not.
    const loop = best > ALIKE && early < best * 0.4 && !fromSpeakers(latest, best)
    seen = loop ? (seen && Math.abs(found - lag) <= 2 ? seen + 1 : 1) : 0
    lag = found
    if (seen < TIMES) return false
    heard = []
    seen = 0
    return true
  }
}
