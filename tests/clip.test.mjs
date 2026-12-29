import assert from 'node:assert/strict'
import test from 'node:test'
import { chunks, createClipBuffer } from '../app/media/clip.mjs'
import { cameraBox } from '../app/media/scene.mjs'
import { defaults } from '../app/studio/options.mjs'
import { tidyScene } from '../app/media/layouts.mjs'

const session = { avcC: new Uint8Array([1, 2, 3]), aac: new Uint8Array([4]) }
// A key frame every two seconds at ten pictures a second, with sound in between.
function run(buffer, from, to, now = session) {
  for (let ms = from; ms < to; ms += 100) {
    buffer.video({ ms, key: ms % 2000 === 0, data: new Uint8Array(10) }, now)
    buffer.audio({ ms: ms + 20, data: new Uint8Array(4) }, now)
  }
}
test('A clip holds the last seconds and starts on a whole picture', () => {
  const buffer = createClipBuffer({ seconds: 30, kbps: 1 })
  assert.equal(buffer.take(), null, 'Nothing yet')
  run(buffer, 0, 10000)
  assert(Math.abs(buffer.take().seconds - 9.9) < 0.01, 'A young buffer gives what it has')
  run(buffer, 10000, 3600000)
  const { seconds, parts } = buffer.take()
  assert(seconds >= 30 && seconds <= 32.1, String(seconds))
  assert.equal(String.fromCharCode(...parts[0].subarray(0, 3)), 'FLV')
  assert.equal(parts[1][11], 0x17, 'The description of the video comes first')
  assert.equal(parts[3][11], 0x17, 'The first picture is a whole one')
  assert(buffer.length < 33, 'An hour of streaming does not fill the memory')
})
test('A change of encoder settings starts the clip again', () => {
  const buffer = createClipBuffer({ seconds: 15, kbps: 1 })
  run(buffer, 0, 20000)
  run(buffer, 20000, 24000, { ...session, avcC: new Uint8Array([9]) })
  assert(buffer.take().seconds < 4)
})
test('A clip leaves in messages of a fair size', () => {
  const parts = Array.from({ length: 50 }, () => new Uint8Array(100))
  const groups = [...chunks(parts, 1000)]
  assert.equal(groups.length, 5)
  assert.equal(groups.flat().length, 50)
})
test('The upright copy knows where the camera is', () => {
  const active = { camera: true, screen: true }
  const { x, y, w, h, shape } = cameraBox(defaults, 'mix', active)
  assert.deepEqual([x, y, w, h, shape], [20, 20, 210, 210, 'Circle'])
  assert.equal(cameraBox(defaults, 'camera', active), null, 'It is the whole picture')
  assert.equal(cameraBox(defaults, 'mix', { screen: true }), null)
  assert.equal(cameraBox({ ...defaults, tall: true }, 'mix', active), null)
  const own = tidyScene({
    id: 'my-one',
    name: 'One',
    pieces: [{ kind: 'camera', x: 50, y: 50, w: 25, h: 25 }],
  })
  assert.equal(cameraBox({ ...defaults, custom: [own] }, 'my-one', active).x, 640)
})
