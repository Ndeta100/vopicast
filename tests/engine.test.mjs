import test from 'node:test'
import assert from 'node:assert/strict'
import { audioClock, createPacer, createSink, slot } from '../app/media/engine.mjs'
import { audioTag, join, videoTag } from '../app/media/flv.mjs'

test('FLV tags carry size, extended time and a matching trailer', () => {
  const data = new Uint8Array([1, 2, 3])
  const tag = videoTag(0x01020304, true, data)
  assert.deepEqual([...tag.slice(0, 11)], [9, 0, 0, 8, 2, 3, 4, 1, 0, 0, 0])
  assert.deepEqual([...tag.slice(11)], [0x17, 1, 0, 0, 0, 1, 2, 3, 0, 0, 0, 19])
  assert.equal(join([tag, audioTag(5, data)]).length, tag.length + 20)
})
test('Frames land on an even grid and extra redraws are skipped', () => {
  assert.equal(slot(0, 60, -1), 0)
  assert.equal(slot(16, 60, 0), 1)
  assert.equal(slot(17, 60, 1), 2)
  assert.equal(slot(17, 60, 2), -1)
  assert.equal(slot(100, 60, 2), 6)
})
test('Audio follows a drifting sound card without jumps', () => {
  const clock = audioClock()
  let last,
    worst = 0
  // A card running 0.1% slow for ten minutes would otherwise be 600 ms out.
  for (let i = 0; i < 28125; i++) {
    const now = (i + 1) * 21.3333 * 1.001
    clock.heard(now - 21.3333 + (i % 7), 1024)
    const time = clock.next()
    if (last !== undefined) assert(time > last && time - last < 22)
    last = time
    if (i > 5000) worst = Math.max(worst, Math.abs(now - 21.33 - time))
  }
  assert(worst < 40, 'Drifted ' + worst.toFixed(1) + ' ms')
})
test('Bitrate drops when packets pile up and recovers slowly', () => {
  const pacer = createPacer(6000)
  assert.equal(pacer.update(100, 0), false)
  assert.equal(pacer.update(1000, 1000), true)
  assert.equal(pacer.kbps, 4200)
  assert.equal(pacer.update(1500, 2000), false)
  for (let t = 5000; t < 40000; t += 3000) pacer.update(1500, t)
  assert.equal(pacer.kbps, 1000)
  assert.equal(pacer.update(0, 41000), false)
  assert.equal(pacer.update(0, 62000), true)
  assert.equal(pacer.kbps, 1200)
  for (let t = 63000; t < 600000; t += 1000) pacer.update(0, t)
  assert.equal(pacer.kbps, 6000)
  assert.equal(pacer.reduced, false)
})
test('An output starts on a key frame and skips to the present when stuck', async () => {
  const sent = []
  let release,
    asked = 0
  const sink = createSink({
    live: true,
    kbps: 6000,
    fail: assert.fail,
    send(parts) {
      sent.push(join(parts))
      return new Promise((resolve) => (release = () => resolve(true)))
    },
  })
  sink.needKey = () => asked++
  const session = { avcC: new Uint8Array([1]), aac: new Uint8Array([2]) }
  const data = new Uint8Array(4)
  sink.video({ ms: 900, key: false, data }, session)
  sink.audio({ ms: 950, data }, session)
  assert.equal(sent.length, 0)
  sink.video({ ms: 1000, key: true, data }, session)
  assert.equal(String.fromCharCode(...sent[0].slice(0, 3)), 'FLV')
  for (let ms = 1033; ms < 6900; ms += 33) sink.video({ ms, key: false, data }, session)
  assert.equal(asked, 1)
  assert(sink.lag() < 100)
  sink.video({ ms: 7000, key: true, data }, session)
  release()
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(sent.at(-1)[11], 0x17)
})
test('Timestamps stay right after many hours of streaming', () => {
  // The basic field runs out after 4.7 hours, so the fourth byte has to carry on from there.
  for (const hours of [1, 4.6, 4.7, 12, 48]) {
    const ms = Math.round(hours * 3600000)
    const tag = videoTag(ms, true, new Uint8Array(4))
    assert.equal(((tag[7] << 24) | (tag[4] << 16) | (tag[5] << 8) | tag[6]) >>> 0, ms)
  }
})
test('Audio stays with a drifting sound card for twelve hours', () => {
  const clock = audioClock()
  const packets = (12 * 3600 * 48000) / 1024
  let worst = 0
  for (let i = 0; i < packets; i++) {
    const now = (i + 1) * (1024000 / 48000) * 1.0002
    clock.heard(now - 1024000 / 48000 + (i % 7), 1024)
    const time = clock.next()
    if (i > 5000) worst = Math.max(worst, Math.abs(now - 21.33 - time))
  }
  assert(worst < 40, 'Drifted ' + worst.toFixed(1) + ' ms')
})

test('Sound that was lost moves the clock at once, late pieces do not', () => {
  const clock = audioClock(480)
  let last = -1
  const feed = (from, to, late = () => 0) => {
    for (let i = from; i < to; i++) {
      clock.heard(i * 10 + late(i), 480)
      const time = clock.next()
      assert(time > last)
      last = time
    }
  }
  feed(0, 1000)
  // A burst that arrives late, up to 200 ms, but complete.
  feed(1000, 1020, (i) => (1020 - i) * 10)
  feed(1020, 1100)
  assert(Math.abs(last - 10990) < 12, 'Moved by late pieces: ' + last)
  // 350 ms never arrive.
  feed(1135, 1200)
  assert(Math.abs(last - 11990) < 12, 'Out of step after a loss: ' + last)
})
