import assert from 'node:assert/strict'
import test from 'node:test'
import {
  asText,
  createReport,
  liveTips,
  readReport,
  review,
  spell,
  timeOf,
} from '../app/studio/report.mjs'

const calm = {
  ...{ fps: 30, mbps: 5.5, dropped: 0, screen: true, mic: 'on', db: -50, volume: 90 },
  streams: [{ slot: 'live', name: 'YouTube', phase: 'Sending', health: 'good' }],
}
const as = (phase, health = 'good') => ({
  streams: [{ slot: 'live', name: 'YouTube', phase, health }],
})
// Speaks in one second out of eight, like someone who is playing.
function stream(seconds, change = () => ({}), failed, picture = { quality: '1080p30', fps: 30 }) {
  const report = createReport(0, picture)
  for (let s = 1; s <= seconds; s++)
    report.sample({ now: s * 1000, ...calm, ...(s % 8 ? {} : { db: -12 }), ...change(s) })
  return report.finish(seconds * 1000, failed)
}

test('A good stream says so and gives no advice', () => {
  const seen = review(stream(3600))
  assert(seen.good)
  assert.equal(seen.advice, '')
  assert.deepEqual(
    seen.facts.map(({ text }) => text),
    ['1 h 0 min', '30 of 30 fps', '5.5 Mbps', 'Clear', '0'],
  )
})
test('Tells when the connection was lost and when it came back', () => {
  const data = stream(600, (s) =>
    s >= 200 && s < 207 ? as(s < 204 ? 'Reconnecting 1/3' : 'Reconnecting 2/3') : {},
  )
  const { moments, good, advice } = review(data)
  assert.deepEqual(moments, [
    { at: '03:20', text: 'Connection to YouTube lost, back after 7 s', kind: 'lost' },
  ])
  assert(!good)
  assert.match(advice, /cable/)
})
test('Lower quality is one moment, and a short hiccup is none', () => {
  const data = stream(900, (s) =>
    s === 50 ? as('Sending', 'slow') : s >= 100 && s < 160 ? as('Sending', 'eased') : {},
  )
  const { moments, advice } = review(data)
  assert.deepEqual(
    moments.map(({ at, text }) => [at, text]),
    [['01:40', 'Quality lowered on YouTube for 1 min to keep it smooth']],
  )
  assert.match(advice, /720p/)
})
test('A stream that failed or was ended while away does not claim to be back', () => {
  const away = (s) => (s > 90 ? as('Reconnecting 1/3') : {})
  const failed = review(stream(100, away, 'Stream receiver disconnected'))
  assert.match(failed.title, /stopped by itself/)
  assert.equal(failed.moments[0].text, 'Connection to YouTube lost')
  assert.equal(review(stream(100, away)).moments[0].text, 'Connection to YouTube lost')
})
test('Judges the voice by the moments someone speaks', () => {
  const speaking = (db) => (s) => (s % 8 ? {} : { db })
  assert.equal(review(stream(1200, speaking(-20))).advice, '')
  const quiet = review(stream(1200, speaking(-32)))
  assert.equal(quiet.facts[3].text, 'Quiet')
  assert.match(quiet.advice, /about 150%/)
  assert.match(review(stream(1200, () => ({ db: -58 }))).advice, /right microphone/)
  assert.match(review(stream(1200, () => ({ mic: 'muted' }))).advice, /was muted/)
  // Title cards and streams without a microphone are nobody's mistake.
  assert.equal(review(stream(1200, () => ({ mic: '' }))).advice, '')
  assert(review(stream(1200, () => ({ mic: 'off' }))).good)
})
test('Blames the PC only when a shared screen or the encoder falls behind', () => {
  const slow = { fps: 18 }
  assert.match(review(stream(300, () => slow)).advice, /too busy/)
  // A camera in a dark room gives fewer pictures. That is not the PC.
  assert.match(review(stream(300, () => ({ ...slow, screen: false }))).advice, /More light/)
  assert.match(review(stream(300, (s) => ({ dropped: s * 2 }))).advice, /too busy/)
})
test('Skipped pictures survive a new encoder', () => {
  assert.equal(stream(10, (s) => ({ dropped: s <= 5 ? s : s - 5 })).dropped, 10)
})
test('Stays small, and unreadable reports are ignored', () => {
  const data = stream(12 * 3600, (s) => (s % 60 < 10 ? as('Sending', 'slow') : {}))
  const text = JSON.stringify(data)
  assert(text.length < 9000, text.length + ' characters')
  assert.equal(data.moments.length + data.more, 720)
  assert.deepEqual(readReport(text), data)
  assert.match(asText(data), /and 660 more/)
  for (const bad of [null, '', '{}', '{"sent":3}', 'null', '[1'])
    assert.equal(readReport(bad), null)
})
test('Times read naturally', () => {
  assert.deepEqual([5, 65, 600, 6120].map(spell), ['5 s', '1 min 5 s', '10 min', '1 h 42 min'])
  assert.deepEqual([31, 4020].map(timeOf), ['00:31', '1:07:00'])
})

test('Game sound, a crackling microphone and a busy PC are reported with a fix for each', () => {
  const faint = { game: 'on', gameDb: -50, gameVolume: 4 }
  const data = stream(600, (s) => ({
    ...faint,
    clipped: s % 10 === 0,
    dropped: s * 2,
    ...(s % 10 ? {} : { usage: { cpu: 96, gpu: 40 } }),
  }))
  const seen = review(data)
  const fact = (name) => seen.facts.find((item) => item.name === name)?.text
  assert.equal(fact('Game sound'), 'Hardly heard')
  assert.equal(fact('Microphone'), 'Too loud')
  assert.equal(fact('Processor'), '96%')
  assert.equal(fact('Graphics card'), '40%')
  assert.equal(fact('Skipped pictures'), '1200')
  assert(seen.advices.length >= 3 && seen.advices.length <= 4)
  assert.equal(seen.advice, seen.advices[0])
  assert.match(seen.advices.join(' '), /it was at 4%.*processor was too busy.*crackled/)
  const without = review(stream(600, () => ({ usage: { cpu: 20, gpu: -1 } })))
  assert(!without.facts.some(({ name }) => name === 'Graphics card'))
})
test('Quiet sound is said during the stream, but a normal one or silence between words is not', () => {
  const ids = (change) => liveTips(stream(300, change)).map(({ id }) => id)
  assert.deepEqual(
    ids(() => ({ game: 'on', gameDb: -50, gameVolume: 4 })),
    ['game'],
  )
  assert.deepEqual(
    ids(() => ({ game: 'on', gameDb: -15, gameVolume: 65 })),
    [],
  )
  assert.deepEqual(
    ids(() => ({ game: 'muted' })),
    [],
  )
  assert.deepEqual(
    ids((s) => (s % 8 ? {} : { db: -35 })),
    ['mic'],
  )
  assert.deepEqual(
    ids(() => ({ db: -58 })),
    [],
  )
  assert.deepEqual(
    ids(() => ({ clipped: true })),
    ['clip'],
  )
})
test('Reports from before these numbers existed can still be read', () => {
  const data = stream(600)
  delete data.game
  delete data.pc
  delete data.mic.clipped
  const old = readReport(JSON.stringify(data))
  assert(review(old).good)
  assert.match(asText(old), /Microphone/)
})

test('A window that broke is in the report, and the report goes on after it', () => {
  const report = createReport(0, { quality: '1080p60', fps: 60 })
  for (let s = 1; s <= 600; s++) report.sample({ now: s * 1000, ...calm, fps: 60, db: -12 })
  const kept = () => readReport(JSON.stringify(report.data()))
  assert(kept().running)
  const after = createReport(700000, { quality: '1080p60', fps: 60 }, kept())
  after.broke('on')
  after.sample({ now: 612000, ...calm, ...as('Connecting') })
  after.sample({ now: 620000, ...calm, fps: 60 })
  const seen = review(after.finish(660000))
  assert(!seen.good)
  assert.equal(seen.title, 'How your stream went')
  assert.equal(seen.facts[0].text, '11 min')
  assert.match(seen.moments[0].text, /restarted. Viewers kept seeing your stream/)
  assert.match(seen.advice, /graphics driver/)
  const gone = createReport(0, { quality: '1080p60', fps: 60 }, kept())
  gone.broke('ended')
  const ended = review(gone.finish(600000, 'Vopicast had a problem and started again.'))
  assert.match(ended.title, /stopped by itself/)
  assert.match(ended.moments[0].text, /and your stream with it/)
  assert(!readReport(JSON.stringify(gone.data())).running)
  // The PC switched off: the saved part says so instead of claiming that all went well.
  const off = createReport(0, { quality: '1080p60', fps: 60 }, kept())
  const closed = review(off.finish(600000, 'Vopicast or your PC closed before the stream ended.'))
  assert.match(closed.title, /stopped by itself/)
  assert.equal(closed.facts[0].text, '10 min')
})
test('A voice at -26 dB is quiet, and so is a stream that is soft as a whole', () => {
  const voice = review(stream(1200, (s) => (s % 8 ? {} : { db: -26 })))
  assert.equal(voice.facts.find(({ name }) => name === 'Microphone').text, 'Quiet')
  const overall = (loudness) => review(stream(600, () => ({ loudness })))
  const fact = (seen) => seen.facts.find(({ name }) => name === 'Overall sound')?.text
  assert.equal(fact(overall(-29)), 'Quiet')
  assert.match(overall(-29).advice, /quieter than most/)
  assert.equal(fact(overall(-16)), 'Good')
  assert(overall(-16).good)
  // Silent title cards do not count, and a stream without any sound has no loudness.
  assert.equal(fact(review(stream(600, (s) => ({ loudness: s < 400 ? -Infinity : -16 })))), 'Good')
  assert.equal(fact(overall(-Infinity)), undefined)
})
