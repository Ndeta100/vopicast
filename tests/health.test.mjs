import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraFailure, cameraName, camerasIn, within } from '../app/media/devices.mjs'
import { createPulse } from '../app/media/health.mjs'
import { cropped, fills } from '../app/media/scene.mjs'
import { defaults } from '../app/studio/options.mjs'

const camera = (label, deviceId = label) => ({ kind: 'videoinput', label, deviceId })
test('The camera people mean comes before infrared and virtual ones', () => {
  const list = [
    camera('Integrated IR Camera'),
    camera('OBS Virtual Camera'),
    { kind: 'audioinput', label: 'Mic', deviceId: 'm' },
    camera('Integrated Camera (04f2:b6d9)'),
    camera('FIRE HD Webcam'),
  ]
  const sorted = camerasIn(list)
  assert.deepEqual(sorted.map(cameraName), [
    ...['Integrated Camera', 'FIRE HD Webcam'],
    ...['OBS Virtual Camera', 'Integrated IR Camera'],
  ])
  assert.equal(cameraName({ label: '' }, 1), 'Camera 2')
})
test('Every camera error says what to do', () => {
  const of = (name, chosen) => cameraFailure({ name }, chosen)
  assert.equal(of('NotAllowedError').fix, 'privacy')
  assert.equal(of('OverconstrainedError', 'x').fix, 'other')
  assert.equal(of('NotFoundError').fix, undefined)
  for (const name of ['NotReadableError', 'AbortError', 'TimeoutError', 'Odd'])
    assert.equal(of(name).fix, 'again')
})
test('A camera that never answers is given up, and closed if it answers late', async () => {
  let closed = ''
  const slow = new Promise((resolve) => setTimeout(resolve, 30, 'stream'))
  await assert.rejects(
    within(5, slow, (stream) => (closed = stream)),
    { name: 'TimeoutError' },
  )
  await slow
  await null
  assert.equal(closed, 'stream')
  assert.equal(await within(50, Promise.resolve(1)), 1)
})
test('A camera that stands still or crawls is noticed once, and a good one never', () => {
  const run = (rate, times) => {
    const pulse = createPulse()
    return Array.from({ length: times }, (_, i) => pulse(i * rate * 2, i * 2000)).filter(Boolean)
  }
  assert.deepEqual(run(30, 40), [])
  assert.deepEqual(run(15, 40), [])
  assert.deepEqual(run(0, 40), ['still'])
  assert.equal(run(8, 8)[0], 'slow')
})
test('Every shape of screen gets a sensible picture without a choice', () => {
  const screen = (videoWidth, videoHeight, whole = true) => ({ videoWidth, videoHeight, whole })
  const show = { ...defaults, kind: 'show' }
  for (const [w, h, filled] of [
    [1920, 1080, false],
    [1366, 768, false],
    [1920, 1200, true],
    [2560, 1600, true],
    [2256, 1504, true],
    [3440, 1440, true],
    [5120, 1440, true],
    [1280, 1024, false],
    [1080, 1920, false],
  ])
    assert.equal(fills(show, screen(w, h)), filled, w + ' × ' + h)
  assert.equal(fills(show, screen(1500, 1000, false)), false, 'A window stays whole')
  assert.equal(fills({ ...show, fill: false }, screen(1920, 1200)), false)
  assert(!cropped({ ...show, tall: true }, screen(1920, 1200)))
})
