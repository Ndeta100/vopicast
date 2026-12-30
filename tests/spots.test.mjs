import test from 'node:test'
import assert from 'node:assert/strict'
import { platformFor, preflight, tallOn, wholeServer } from '../app/media/platforms.mjs'
import { cameraRect } from '../app/media/scene.mjs'
import { moved, placed, putBack, settle, spotAt, tidySpots } from '../app/media/spots.mjs'
import { createJudge, nextTry, stripes } from '../app/media/torn.mjs'
import { defaults, restore } from '../app/studio/options.mjs'

test('Something dragged stays where it was put, in each picture shape', () => {
  let options = { ...defaults }
  const box = { left: 300, top: 200, w: 200, h: 100, s: 2 }
  options = { ...options, ...moved(options, 'goal', spotAt(options, box)) }
  const { x, y, w, h } = placed(options, 'goal', 100, 50)
  assert.deepEqual([x, y, w, h].map(Math.round), [300, 200, 200, 100])
  assert.equal(placed({ ...options, tall: true }, 'goal', 100, 50), null)
  assert.equal(placed({ ...options, ...putBack(options, 'goal') }, 'goal', 100, 50), null)
  // Thrown out of the picture, it stops at the edge, also when its words get longer.
  options = { ...options, ...moved(options, 'links', spotAt(options, { ...box, left: 9000 })) }
  const wide = placed(options, 'links', 300, 50)
  assert.equal(Math.round(wide.x + wide.w), 1268)
  assert.deepEqual(settle(options, { goalPlace: 'Top left' }).spots.wide.goal, undefined)
})

test('Damaged places from storage are left out', () => {
  const saved = { wide: { goal: { x: 5, y: -1, s: 99 }, chat: { x: 'a' }, evil: {} }, tall: 3 }
  assert.deepEqual(tidySpots(saved), { wide: { goal: { x: 1, y: 0, s: 2.5 } }, tall: {} })
  const back = restore({ quality: '1080p30', tallLayout: 'x', tallCamera: 9999 })
  assert.deepEqual([back.tallLayout, back.tallCamera], ['stack', 640])
})

const picture = (good, height = 100, seed = 1) => {
  const pixels = new Uint8ClampedArray(48 * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < 48; x++) {
      const row = Math.min(y, good - 1)
      const v = 60 + ((x * 37 + row * 71 + seed * 13 + x * row * seed) % 90)
      pixels.set([v, v, v, 255], (y * 48 + x) * 4)
    }
  return pixels
}
test('Stripes of an unfinished camera picture are found, and real pictures are left alone', () => {
  assert.equal(stripes(picture(100), 48, 100), 0)
  assert(Math.abs(stripes(picture(77), 48, 100) - 0.24) < 0.02)
  assert.equal(stripes(new Uint8ClampedArray(48 * 100 * 4), 48, 100), 0, 'A black bar')
  const drawnOne = picture(77)
  for (let y = 1; y < 30; y++) drawnOne.copyWithin(y * 192, 0, 192)
  assert.equal(stripes(drawnOne, 48, 100), 0, 'A virtual camera is not broken')
  const judge = createJudge()
  const row = (seed) => picture(100, 100, seed).slice(-192)
  assert.equal(judge(0.2, row(1)).cut, 0, 'Once is nothing')
  assert(judge(0.23, row(2)).cut >= 0.23)
  assert.deepEqual((({ broken, steady }) => [broken, steady])(judge(0.15, row(3))), [true, false])
  const same = createJudge()
  for (const i of [1, 2]) same(0.23, row(i))
  assert(!same(0.22, row(3)).broken, 'Three alike can be chance')
  for (const i of [4, 5]) same(0.23, row(i))
  const sure = same(0.22, row(6))
  assert(sure.broken && sure.steady, 'The camera itself')
  const still = createJudge()
  let last
  for (let i = 0; i < 6; i++) last = still(0.2, row(1))
  assert(!last.broken && !last.cut, 'A still image is not a broken camera')
  const first = { cameraHeight: 1080, cameraFps: 60 }
  assert.deepEqual(nextTry({ height: 1080, fps: 60 }), { cameraHeight: 720, cameraFps: 30 })
  assert.deepEqual(nextTry({ height: 720, fps: 30, first }), { ...first, last: true })
  assert.equal(nextTry({ height: 720, fps: 30 }), null)
})
test('The broken part of the camera never shows', () => {
  const camera = { videoWidth: 1920, videoHeight: 1080, cut: 0.25 }
  const { dw, dh, full } = cameraRect(camera, defaults, 1280, 720)
  assert(dw >= 1280 && dh >= 720 && Math.abs(dh / full - 0.75) < 1e-9)
})

test('Kick, and YouTube in both shapes', () => {
  const address = 'rtmps://fa723fc1b171.global-contribute.live-video.net'
  assert.equal(platformFor(address), 'kick')
  assert.equal(platformFor('rtmps://ingest.global-contribute.live-video.net:443/app'), 'twitch')
  assert.equal(wholeServer('kick', address + '/'), address + ':443/app')
  assert.equal(wholeServer('kick', address + ':443/app'), address + ':443/app')
  assert.equal(wholeServer('custom', address), address)
  assert.equal(tallOn('youtube', { tall: true }, true), true)
  assert.equal(tallOn('youtube', { tall: true }, false), false)
  assert.equal(tallOn('tiktok', { tall: false }, true), true)
  const [first] = preflight({ active: {}, scene: 'intro', platform: 'youtube', tall: true })
  assert.equal(first.ok, true)
})
