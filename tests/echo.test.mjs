import test from 'node:test'
import assert from 'node:assert/strict'
import { broadband, colour, createEchoGuard, EDGES, STEP } from '../app/media/echo.mjs'

const BANDS = EDGES.length - 1
const seconds = (n) => (n * 1000) / STEP
const dB = (levels) => colour(levels.map((v) => Math.max(-75, 20 * Math.log10(v + 1e-6) - 20)))
const mix = (...parts) =>
  Array.from({ length: BANDS }, (_, b) => Math.hypot(...parts.map(([p, gain]) => p[b] * gain)))
// The limiter keeps the sum of everything from growing.
const limit = (levels) => {
  const total = Math.hypot(...levels)
  return total > 0.6 ? levels.map((v) => (v * 0.6) / total) : levels
}
function random(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
// Syllables of uneven length, strength and colour, with pauses between sentences.
function speech(next) {
  let left = 0,
    sound
  return () => {
    if (left-- <= 0) {
      const pause = next() < 0.25
      left = pause ? 3 + next() * 20 : 1 + next() * 5
      const middle = next() * BANDS
      const level = pause ? 0.001 : 0.05 + next() * 0.4
      sound = Array.from({ length: BANDS }, (_, b) => level * Math.exp(-Math.abs(b - middle) / 2))
    }
    return sound.map((v) => v * (0.8 + next() * 0.4))
  }
}

// A fainter echo dies away by itself.
test('An echo is caught within half a minute, also while the person keeps talking', () => {
  for (const delay of [2, 5, 12, 30])
    for (const strength of [0.7, 1])
      for (const talking of [true, false]) {
        const next = random(delay * 100 + strength * 10)
        const talk = speech(next)
        const guard = createEchoGuard()
        const out = []
        let caught = 0
        for (let i = 0; i < seconds(delay + 30) && !caught; i++) {
          const voice = talking || i < seconds(delay + 4) ? talk() : Array(BANDS).fill(0.001)
          const back = out[i - seconds(delay)] || voice
          const heard = limit(mix([voice, 1], [back, i < seconds(delay) ? 0 : strength]))
          out.push(heard)
          if (guard(dB(heard), dB(heard))) caught = i
        }
        const took = caught / seconds(1) - delay
        assert(
          caught && took < 30,
          `${delay} s, ${strength}, talking ${talking}: ${caught ? took : 'missed'}`,
        )
      }
})
test('An hour of talking over a game never look like an echo', () => {
  const next = random(7)
  const [talk, game] = [speech(next), speech(next)]
  const guard = createEchoGuard()
  for (let i = 0; i < seconds(3600); i++) {
    const [voice, noise] = [talk(), game()]
    const mic = mix([voice, 1], [noise, 0.1])
    assert(!guard(dB(mic), dB(mix([mic, 1], [noise, 0.6]))), 'Muted at ' + i / seconds(1) + ' s')
  }
})

// From a real football stream: the crowd's chant came round again after 27 s, the speakers played
// it into the mic, and the mic went off for the rest of the match.
test('A game that repeats its crowd through the speakers is not an echo', () => {
  const run = (tellsPc) => {
    const next = random(11)
    const chant = Array.from({ length: seconds(27.4) }, speech(next))
    const talk = speech(next)
    const guard = createEchoGuard()
    const game = []
    for (let i = 0; i < seconds(180); i++) {
      game.push(chant[i % chant.length])
      const mic = mix(
        [game[Math.max(0, i - 1)], 0.3],
        [talk(), i % seconds(40) < seconds(6) ? 1 : 0],
      )
      const out = mix([mic, 1], [game[i], 0.6])
      if (guard(dB(mic), dB(out), tellsPc ? dB(game[i]) : undefined)) return true
    }
    return false
  }
  assert.equal(run(false), true, 'This is what went wrong')
  assert.equal(run(true), false)
})
test('A phone playing the stream is still caught while a game plays', () => {
  const next = random(5)
  const [talk, crowd] = [speech(next), speech(next)]
  const guard = createEchoGuard()
  const out = []
  let caught = false
  for (let i = 0; i < seconds(60) && !caught; i++) {
    const game = crowd()
    const mic = limit(mix([talk(), 1], [out[i - seconds(12)] || game, i < seconds(12) ? 0 : 1]))
    out.push(limit(mix([mic, 1], [game, 0.3])))
    caught = guard(dB(mic), dB(out[i]), dB(game))
  }
  assert(caught)
})

test('A delayed train of narrow tones alone cannot lock the microphone off', () => {
  const spectrum = new Float32Array(1024).fill(-100)
  assert.equal(broadband(spectrum, 48000), false)
  spectrum.set([-45, -24, -16, -18, -38], 41)
  const tone = broadband(spectrum, 48000)
  assert.equal(tone, false)
  spectrum[85] = -18
  assert.equal(broadband(spectrum, 48000), true)

  const run = (diverse) => {
    const guard = createEchoGuard()
    const next = random(17)
    const pulses = Array.from({ length: seconds(25) }, () => {
      const levels = Array(BANDS).fill(0)
      if (next() < 0.25) levels[3] = 0.3
      return dB(levels)
    })
    return pulses.some((out, i) =>
      guard(pulses[i - seconds(3)] || Array(BANDS).fill(0), out, undefined, diverse),
    )
  }
  assert.equal(run(true), true)
  assert.equal(run(tone), false)
})
