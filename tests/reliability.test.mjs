import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { supervise, healthOf } from '../app/media/output.mjs'
import { createTwitch } from '../desktop/accounts/twitch.cjs'
import { args } from '../desktop/output/encoder.cjs'

test('AMD output excludes x264-only settings', () => {
  const flags = args(
    { server: 'rtmp://localhost/live', key: 'test', quality: '1080p60' },
    'h264_amf',
  )
  assert(flags.includes('h264_amf'))
  assert(!flags.includes('zerolatency'))
})
const run = (attempt, delays = [1, 1], stable) => {
  const encoders = []
  return new Promise((resolve) =>
    supervise(
      {
        options: { live: true, reconnect: true, encoder: 'auto' },
        status() {},
        done: (note) => resolve({ note, encoders }),
      },
      async (s) => {
        encoders.push(s.options.encoder)
        await attempt(s, encoders.length)
      },
      delays,
      stable,
    ),
  )
}
test('Reconnection is bounded and keeps the graphics card until the last try', async () => {
  const { note, encoders } = await run((s) => s.done('Stream receiver disconnected', null, true))
  assert.equal(note, 'Stream receiver disconnected')
  assert.deepEqual(encoders, ['auto', 'auto', 'cpu'])
})
test('An encoder fault switches to software at once', async () => {
  const { encoders } = await run((s) => s.done('Video encoder error', null, true))
  assert.deepEqual(encoders, ['auto', 'cpu', 'cpu'])
})
test('A stream that recovered can survive more outages than one retry budget', async () => {
  const { encoders } = await run(
    async (s, n) => {
      if (n <= 6) {
        s.status('Sending')
        await delay(15)
      }
      s.done('Stream receiver disconnected', null, true)
    },
    [1, 1],
    10,
  )
  assert.equal(encoders.length, 8)
  assert.equal(encoders[5], 'auto')
})
test('Closing the window ends the session instead of reconnecting', async () => {
  let notify,
    opened = 0,
    unsubscribed = false
  const ended = new Promise((resolve) =>
    supervise(
      {
        options: { live: true, reconnect: true },
        desktop: {
          subscribe(fn) {
            notify = fn
            return () => (unsubscribed = true)
          },
        },
        status() {},
        done: resolve,
      },
      async (s) => {
        opened++
        return () => s.done('Encoder stopped with code 1', null, true)
      },
      [1],
    ),
  )
  await delay(5)
  notify({ type: 'stop' })
  await ended
  await delay(15)
  assert.equal(opened, 1)
  assert(unsubscribed)
})
test('Connection health warns early and does not flicker', () => {
  assert.equal(healthOf(1), 'good')
  assert.equal(healthOf(4), 'slow')
  assert.equal(healthOf(2, 'slow'), 'slow')
  assert.equal(healthOf(12, 'slow'), 'bad')
  assert.equal(healthOf(5, 'bad'), 'bad')
  assert.equal(healthOf(0, 'bad'), 'good')
})
test('Stopping during a retry never starts a new stream', async () => {
  let count = 0
  const stop = supervise(
    { options: { live: true, reconnect: true }, status() {}, done() {} },
    async (s) => {
      count++
      s.done('', null, true)
    },
    [1],
  )
  stop()
  await delay(15)
  assert.equal(count, 1)
})
test('OAuth restricts browser destinations and keeps the key in the desktop process', async () => {
  const samples = [
    { verification_uri: 'https://example.org/' },
    { verification_uri: 'https://www.twitch.tv/activate', device_code: 'unit', expires_in: 30 },
    { access_token: 'test' },
    { data: [{ id: '100', login: 'channel' }] },
    { data: [{ stream_key: 'test' }] },
  ]
  const twitch = createTwitch(async () => ({ ok: true, json: async () => samples.shift() }))
  await assert.rejects(twitch.begin('testclientid'))
  await twitch.begin('testclientid')
  assert.equal(await twitch.poll(), 'channel')
  assert.equal(twitch.destination().key, 'test')
  twitch.disconnect()
  assert.throws(() => twitch.destination())
})

import { candidates } from '../desktop/output/hardware.cjs'
import { cameraSettings, micSettings } from '../app/media/devices.mjs'
test('NVENC preference and 60 fps live output', () => {
  assert.equal(candidates('h264_nvenc')[0], 'h264_nvenc')
  assert.deepEqual(candidates('cpu'), [])
  const flags = args(
    { quality: '1080p60', server: 'rtmp://localhost/live', key: 'test' },
    'h264_nvenc',
  )
  assert.equal(flags[flags.indexOf('-g') + 1], '120')
  assert.equal(flags[flags.indexOf('-r') + 1], '60')
  assert(flags.includes('h264_nvenc'))
  assert(!flags.includes('zerolatency'))
})
test('Studio and local check share requested source constraints', () => {
  const opts = { voice: true, autoGain: false, cameraHeight: 2160, cameraFps: 60 }
  assert.equal(cameraSettings(opts).width.ideal, 3840)
  assert.equal(cameraSettings(opts).frameRate.ideal, 60)
  assert.equal(micSettings(opts).autoGainControl, false)
  assert.equal(micSettings(opts).sampleRate.ideal, 48000)
})

import { renderProgram } from '../app/media/compositor.mjs'
test('Compositor follows the video clock and releases callbacks on scene changes', () => {
  let next,
    draws = 0,
    canceled = false
  const screen = {
    videoWidth: 1920,
    videoHeight: 1080,
    requestVideoFrameCallback(cb) {
      next = cb
      return 7
    },
    cancelVideoFrameCallback(id) {
      canceled = id === 7
    },
  }
  const canvas = {
    getContext: () => ({
      setTransform() {},
      fillRect() {},
      drawImage() {
        draws++
      },
    }),
  }
  const dispose = renderProgram(canvas, { screen }, { scene: 'screen' }, 1920, 60, true)
  try {
    next(100)
    next(105)
    next(117)
    next(133.3)
    assert.equal(draws, 4)
  } finally {
    dispose()
  }
  assert(canceled)
})
test('Camera overlay keeps full frame rate over a still screen', (t) => {
  // A clock of its own, because timers in Node on Windows are too coarse for 30 fps.
  let clock = 1000,
    tick
  t.mock.method(performance, 'now', () => clock)
  t.mock.method(globalThis, 'setInterval', (draw, every) => {
    tick = { draw, every }
  })
  let draws = 0
  const size = { videoWidth: 1920, videoHeight: 1080 }
  const screen = { ...size, requestVideoFrameCallback: () => 1, cancelVideoFrameCallback() {} }
  const ctx = new Proxy(
    { drawImage: (source) => source === screen && draws++ },
    { get: (target, key) => target[key] || (() => {}), set: () => true },
  )
  const options = { scene: 'mix', x: 0, y: 1, size: 210, shape: 'Circle' }
  const dispose = renderProgram(
    { getContext: () => ctx },
    { screen, camera: size },
    options,
    1920,
    30,
    true,
  )
  for (const end = clock + 2000; clock + tick.every <= end;) {
    clock += tick.every
    tick.draw()
  }
  dispose()
  assert(draws >= 50 && draws <= 66, 'Composed ' + draws + ' frames in two seconds')
})
