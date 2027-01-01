import assert from 'node:assert/strict'
import test from 'node:test'
import { closeUp, createCloseup, point } from '../app/media/closeup.mjs'
import { view } from '../app/media/scene.mjs'
import { placeOnScreen } from '../desktop/capture/pointer.cjs'

const box = { x: 0, y: 0, w: 1280, h: 720 }
const wide = { videoWidth: 3440, videoHeight: 1440 }
const whole = { x: 0, y: 92, w: 1280, h: 536 }
const run = (closeup, ms, from, screen = wide, rect = whole) => {
  let seen
  for (let t = from; t <= from + ms; t += 16) seen = closeUp(closeup, rect, screen, box, t)
  return seen
}
const covers = ({ x, y, w, h }) => x <= 0.01 && y <= 0.01 && x + w >= 1279.99 && y + h >= 719.99

test('Zooming in doubles the size around the mouse and never shows an empty edge', () => {
  for (const mouse of [
    { x: 0, y: 0 },
    { x: 0.2, y: 0.5 },
    { x: 1, y: 1 },
  ]) {
    const closeup = createCloseup()
    point(closeup, mouse)
    closeup.on = true
    const seen = run(closeup, 2000, 1000)
    assert(Math.abs(seen.w - 2560) < 0.01)
    assert(covers(seen), JSON.stringify(seen))
    // The mouse itself is always in the picture.
    const at = seen.x + mouse.x * seen.w
    assert(at >= -0.01 && at <= 1280.01)
  }
})
test('The picture rests while the mouse moves near the middle, and follows when it leaves', () => {
  const closeup = createCloseup()
  point(closeup, { x: 0.5, y: 0.5 })
  closeup.on = true
  const still = run(closeup, 2000, 0)
  point(closeup, { x: 0.6, y: 0.5 })
  assert.deepEqual(run(closeup, 1000, 2016), still)
  point(closeup, { x: 0.75, y: 0.5 })
  assert(run(closeup, 2000, 4000).x < still.x - 100)
})
test('Turned off, the picture returns to exactly where it was', () => {
  const closeup = createCloseup()
  point(closeup, { x: 0.1, y: 0.1 })
  assert.equal(closeUp(closeup, whole, wide, box, 10), whole)
  closeup.on = true
  run(closeup, 1000, 16)
  closeup.on = false
  assert.equal(run(closeup, 1000, 1020), whole)
})
test('It also works on a filled picture, in a tall one and on an ordinary screen', () => {
  for (const [screen, options] of [
    [wide, { fill: true }],
    [wide, { fill: true, tall: true }],
    [{ videoWidth: 1920, videoHeight: 1080 }, {}],
  ]) {
    const before = view(screen, options)
    const closeup = createCloseup()
    closeup.on = true
    closeup.level = 1
    const after = view(screen, { ...options, closeup })
    assert(after.w >= before.w * 1.49, `${before.w} to ${after.w}`)
  }
})

test('The mouse only counts on the screen that is shared', () => {
  const all = [
    { id: 1, bounds: { x: 0, y: 0, width: 3440, height: 1440 } },
    { id: 2, bounds: { x: -1920, y: 0, width: 1920, height: 1080 } },
  ]
  const second = { id: 'screen:1:0', display_id: '2' }
  assert.deepEqual(placeOnScreen(second, { x: -960, y: 540 }, all), { x: 0.5, y: 0.5 })
  assert.equal(placeOnScreen(second, { x: 10, y: 540 }, all), null)
  assert.equal(placeOnScreen({ id: 'window:5:0' }, { x: 10, y: 10 }, all), null)
  assert.equal(placeOnScreen(null, { x: 10, y: 10 }, all), null)
})
