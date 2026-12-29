import test from 'node:test'
import assert from 'node:assert/strict'
import { isBlack, watchForBlack } from '../app/media/black.mjs'

test('Only a picture with nothing in it counts as black', () => {
  assert(isBlack([0, 0, 0, 255, 4, 4, 4, 255]))
  assert(!isBlack([0, 0, 0, 255, 0, 0, 40, 255]))
})
test('Warns once after a lasting black picture, not after a loading screen', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const frames = [0, 0, 90, 0, 0, 0, 0, 0]
  let warned = 0
  watchForBlack(
    { videoWidth: 1920 },
    () => warned++,
    () => [frames.shift(), 0, 0, 255],
  )
  t.mock.timers.tick(5 * 2000)
  assert.equal(warned, 0)
  t.mock.timers.tick(10 * 2000)
  assert.equal(warned, 1)
})
