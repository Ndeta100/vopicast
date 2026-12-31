import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFinder, createReach, cutOf, needNow, stripsOf } from '../app/media/edges.mjs'
import { adapts, opened, view } from '../app/media/scene.mjs'
import { defaults, restore } from '../app/studio/options.mjs'

const wide = { videoWidth: 3440, videoHeight: 1440, whole: true }
const [W, H] = [147, 480]
// A game that moves, with things drawn over it that do not.
function scene(step, draw = () => null) {
  const grey = new Uint8Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const world = ((x + step * 7) >> 3) * 31 + ((y + step * 5) >> 3) * 57
      grey[y * W + x] = draw(x, y) ?? 60 + ((world * 73) % 120)
    }
  return grey
}
const letters = (x, y) =>
  x >= 20 && x < 70 && y >= 40 && y < 56 ? ((x >> 1) % 3 && (y >> 1) % 4 ? 240 : 10) : null
const watch = (draw, moves = true) => {
  const find = createFinder(W, H)
  let box
  for (let i = 0; i < 12; i++) box = find(scene(moves ? i : 0, draw))
  return box
}
test('A button at the edge of a moving game is found, and only that', () => {
  const box = watch(letters)
  assert(box, 'Not found')
  assert(Math.abs(box.left * W - 20) <= 8 && Math.abs(box.right * W - 70) <= 8, JSON.stringify(box))
  assert(box.top * H >= 32 && box.bottom * H <= 64)
  assert.equal(watch(), null, 'The game itself is not a button')
  assert.equal(watch(letters, false), null, 'A still desktop says nothing')
  const bar = (x, y) => (y > 440 ? 20 : null)
  assert.equal(watch(bar), null, 'An empty bar across the screen')
  const black = () => 0
  assert.equal(watch(black), null, 'Black bars beside a 16:9 game')
})

test('The picture opens once, stays, and does not go in and out', () => {
  const cut = cutOf(wide)
  const reach = createReach(cut)
  const seen = { left: 0.03, right: 0.1, top: 0.05, bottom: 0.08 }
  assert.equal(reach(seen, 0), cut)
  assert.equal(reach(null, 400), cut, 'One look is not enough')
  let time = 800
  const look = (what, times) => {
    let now
    for (let i = 0; i < times; i++) now = reach(what, (time += 400))
    return now
  }
  const open = look(seen, 3)
  assert.equal(open.left, 0.03)
  assert.equal(open.right, cut.right, 'Nothing was seen on the right')
  assert.equal(look(null, 100), open, 'Stays for a while')
  assert.equal(look(seen, 60), open)
  assert.equal(look(null, 100), open, 'Counts from the last time it was seen')
  assert.deepEqual(look(null, 30), cut)
  look(seen, 3)
  assert.equal(look(null, 400).left, 0.03, 'Waits longer the second time')
})

test('What a game draws at the edge comes into view, with no more bars than needed', () => {
  const options = { ...defaults, scene: 'mix' }
  const box = { x: 0, y: 0, w: 1280, h: 720 }
  const plain = view(wide, options)
  assert.equal(plain.h, 720)
  const need = (to) => ({ ...wide, need: { from: cutOf(wide), to, at: -Infinity } })
  const left = view(need({ ...cutOf(wide), left: 0.06 }), options)
  assert(left.x + 0.06 * left.w >= -0.01, 'The button is in the picture')
  assert(left.h > 720 / 1.344 && left.h < 720)
  assert.equal(left.x + left.w / 2, 640)
  const all = view(need({ left: 0, right: 1, top: 0, bottom: 1 }), options)
  assert(Math.abs(all.w - 1280) < 0.01 && Math.abs(all.x) < 0.01, 'Never smaller than whole')
  const seen = need({ left: 0, right: 1, top: 0, bottom: 1 })
  assert(opened(options, seen) && !opened(options, wide))
  assert(!opened(options, need({ ...cutOf(wide), left: 0.06 })), 'Only when nothing is cut')
  assert(!opened({ ...options, fill: true, screenSides: 0 }, seen), 'A fixed choice wins')
  for (const mine of [{ screenSides: 0 }, { screenX: 0 }, { tall: true, kind: 'game' }])
    assert(!adapts({ ...options, ...mine }, wide), JSON.stringify(mine))
  assert(!adapts({ ...options, fill: false }, wide))
  const at = (screenSides) => view(wide, { ...options, screenSides }).h
  assert.equal(at(0), 720)
  assert(Math.abs(at(100) - (1280 * 1440) / 3440) < 0.01)
  assert(at(50) < at(0) && at(50) > at(100))
  const small = view(need({ left: 0, right: 1, top: 0, bottom: 1 }), options, {
    ...box,
    w: 640,
    h: 360,
  })
  assert(Math.abs(small.w - 640) < 0.01)
})

test('A laptop screen watches above and below, a stream-shaped one nothing', () => {
  const laptop = { videoWidth: 1920, videoHeight: 1200 }
  assert.deepEqual(
    stripsOf(laptop, cutOf(laptop)).map(({ part }) => [part.w, part.h]),
    [
      [1920, 60],
      [1920, 60],
    ],
  )
  const same = { videoWidth: 2560, videoHeight: 1440 }
  assert.deepEqual(stripsOf(same, cutOf(same)), [])
  assert.deepEqual(
    stripsOf(wide, cutOf(wide)).map(({ width, height }) => [width, height]),
    [
      [147, 480],
      [147, 480],
    ],
  )
})

test('The change is smooth, and a saved choice is kept', () => {
  const need = {
    from: { left: 0.2, top: 0, right: 0.8, bottom: 1 },
    to: { left: 0, top: 0, right: 1, bottom: 1 },
    at: 1000,
  }
  assert.equal(needNow(need, 1000).left, 0.2)
  assert(Math.abs(needNow(need, 1325).left - 0.1) < 0.001)
  assert.equal(needNow(need, 9000).left, 0)
  assert.equal(restore({ quality: '1080p30' }).screenSides, null)
  assert.equal(restore({ quality: '1080p30', screenSides: 140 }).screenSides, 100)
})
