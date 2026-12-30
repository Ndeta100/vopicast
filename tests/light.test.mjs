import assert from 'node:assert/strict'
import test from 'node:test'
import { averageOf, cameraLight, faceLevel, lightNeeded } from '../app/media/light.mjs'
import { preflight } from '../app/media/platforms.mjs'
import { restore } from '../app/studio/options.mjs'

test('a dark camera is lifted and a bright one is left alone', () => {
  assert.equal(lightNeeded(0.5), 0)
  assert(lightNeeded(0.3) > 5 && lightNeeded(0.3) < 40)
  assert.equal(lightNeeded(0.05), 80)
  assert.equal(averageOf([255, 255, 255, 255, 0, 0, 0, 255]).toFixed(2), '0.50')
  assert.equal(cameraLight({}, { autoLight: false, light: 40 }), 40)
})
test('a bright wall does not leave a dark face dark', () => {
  const pixels = new Uint8ClampedArray(48 * 27 * 4).fill(200)
  const inFace = (x, y) => x > 0.35 && x < 0.65 && y > 0.1
  for (let y = 0; y < 27; y++)
    for (let x = 0; x < 48; x++)
      if (inFace((x + 0.5) / 48, (y + 0.5) / 27))
        pixels.fill(30, (y * 48 + x) * 4, (y * 48 + x) * 4 + 3)
  assert(faceLevel(pixels, 48, 27) < averageOf(pixels) - 0.15)
  assert(faceLevel(pixels, 48, 27, (x, y) => +inFace(x, y)) < 0.2)
})
test('older settings move the camera off the score, but only from the old default', () => {
  const quality = '1080p30'
  assert.equal(restore({ quality, x: 0, y: 1, light: 0 }).y, 0)
  assert.equal(restore({ quality, x: 0, y: 1, light: 0 }).autoLight, true)
  assert.equal(restore({ quality, x: 1, y: 1, light: 30 }).y, 1)
  assert.equal(restore({ quality, x: 1, y: 1, light: 30 }).autoLight, false)
  assert.equal(restore({ quality, since: 2, x: 0, y: 1 }).y, 1)
})
test('the check before going live speaks up about games', () => {
  const base = {
    ...{ scene: 'mix', sceneName: 'Gameplay', micLevel: 90, soundLevel: 65, kind: 'game' },
    active: { screen: true, mic: true },
  }
  const fixes = (more) => preflight({ ...base, ...more }).flatMap(({ fix }) => fix ?? [])
  assert.deepEqual(fixes({ whole: true, small: true }), ['fill', 'intro', 'sound'])
  const ready = { ...base.active, sound: true }
  assert.deepEqual(fixes({ whole: true, gameOpen: true, active: ready }), [])
  assert.deepEqual(fixes({ kind: 'show', whole: true }), [])
})

test('The game goes quieter under a voice, once for older settings and never against a later choice', () => {
  const quality = '1080p60'
  assert.equal(restore({ quality, since: 2, duck: false }).duck, true)
  assert.equal(restore({ quality, since: 3, duck: false }).duck, false)
  assert.equal(restore({ quality, since: 3, fill: false }).fill, null)
  assert.equal(restore({ quality, since: 4, fill: false }).fill, false)
})
