import test from 'node:test'
import assert from 'node:assert/strict'
import { createSink } from '../app/media/engine.mjs'
import { createClusters, parametersOf, uint } from '../app/media/mkv.mjs'
import { opening, windowsName } from '../app/media/handover.mjs'

const avcC = new Uint8Array([1, 100, 0, 42, 255, 225, 0, 2, 103, 9, 1, 0, 1, 104])
const find = (data, ...wanted) => {
  let count = 0
  for (let i = 0; i <= data.length - wanted.length; i++)
    if (wanted.every((value, k) => data[i + k] === value)) count++
  return count
}
test('Numbers and changed encoder settings are written as Matroska expects', () => {
  assert.deepEqual([...uint(0)], [0])
  assert.deepEqual([...uint(1000000)], [15, 66, 64])
  assert.deepEqual([...parametersOf(avcC)], [0, 0, 0, 2, 103, 9, 0, 0, 0, 1, 104])
})
test('A cluster starts at each key frame and before its 16-bit times run out', () => {
  const cluster = createClusters()
  const opens = (data) => find(data, 0x1f, 0x43, 0xb6, 0x75)
  const data = new Uint8Array(3)
  assert.equal(opens(cluster(0, 1, true, data)), 1)
  assert.equal(opens(cluster(33, 1, false, data)), 0)
  assert.equal(opens(cluster(20100, 2, true, data)), 1)
  assert.equal(opens(cluster(20133, 1, true, data)), 1)
})
test('A recording keeps its tracks apart, and other outputs only get the mix', async () => {
  const session = { avcC, aac: new Uint8Array([17, 144]) }
  const collect = (more) => {
    const parts = []
    const sink = createSink({
      kbps: 1,
      send: async (list) => (parts.push(...list), true),
      fail: assert.fail,
      ...more,
    })
    sink.video({ ms: 5, key: true, data: new Uint8Array([1]) }, session)
    for (const number of [0, 1, 2])
      sink.audio({ ms: 9, data: new Uint8Array([70 + number]), number }, session)
    return parts
  }
  const stems = [{ name: 'Microphone' }, { name: 'Music' }]
  const tracks = collect({ stems, size: { width: 1920, height: 1080 } })
  const plain = collect({})
  await new Promise((resolve) => setTimeout(resolve, 5))
  // Track 2 is the mix, then one for each kind of sound.
  assert.deepEqual(
    tracks.slice(-3).map((part) => [part.at(-5), part.at(-1)]),
    [
      [0x82, 70],
      [0x83, 71],
      [0x84, 72],
    ],
  )
  assert.match(new TextDecoder().decode(tracks[0]), /Everything.*Microphone.*Music/s)
  assert(plain.some((part) => part.includes(70)) && !plain.some((part) => part.includes(72)))
})
test('The openings for the live picture come from the difference of two paintings', () => {
  const to = new Uint8Array(2)
  opening([10, 10, 10, 255, 0, 0, 0, 255], [10, 10, 10, 255, 128, 128, 128, 255], to, 1, 0)
  assert.deepEqual([...to], [0, 128])
  assert.equal(windowsName('Default - Microphone (RAPAX) (1b1c:0a00)'), 'Microphone (RAPAX)')
})
