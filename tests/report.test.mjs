import assert from 'node:assert/strict'
import test from 'node:test'
import { asText, createReport, readReport, review, spell, timeOf } from '../app/studio/report.mjs'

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
    ['1 h 0 min', '30 of 30 fps', '5.5 Mbps', 'Clear'],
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
