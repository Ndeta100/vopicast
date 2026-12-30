import test from 'node:test'
import assert from 'node:assert/strict'
import { bounds, paint, sceneAfterLoss } from '../app/media/scene.mjs'

test('Camera stays within the preview at every corner and size', () => {
  for (const x of [0, 0.5, 1])
    for (const y of [0, 0.5, 1])
      for (const size of [100, 210, 480])
        for (const shape of ['Circle', 'Square', 'Wide']) {
          const { left, top, w, h } = bounds({ x, y, size, shape })
          assert(left >= 20 && top >= 20 && left + w <= 1260 && top + h <= 700)
          if (x === 1) assert.equal(left + w, 1260)
          if (y === 1) assert.equal(top + h, 700)
          assert.equal(w / h, shape === 'Wide' ? 16 / 9 : 1)
        }
})
test('Screen is letterboxed, camera is cropped and mirrored', () => {
  const calls = []
  const ctx = new Proxy(
    {},
    {
      get:
        (_, key) =>
        (...args) =>
          calls.push([key, ...args]),
    },
  )
  const screen = { videoWidth: 720, videoHeight: 720 },
    camera = { videoWidth: 1280, videoHeight: 720 }
  paint(ctx, { screen, camera }, { shape: 'Circle', size: 180, x: 0, y: 1, mirror: true })
  assert.deepEqual(
    calls.filter(([name]) => name === 'drawImage'),
    [
      ['drawImage', screen, 280, 0, 720, 720],
      ['drawImage', camera, -160, -90, 320, 180],
    ],
  )
  assert.deepEqual(
    calls.find(([name]) => name === 'scale'),
    ['scale', -1, 1],
  )
})

import encoder from '../desktop/output/encoder.cjs'
test('Publish only to valid streaming destinations', () => {
  assert.equal(
    encoder.destination('rtmps://example.com/live/', 'abc?x=y'),
    'rtmps://example.com/live/abc?x=y',
  )
  for (const url of ['file:///tmp', 'https://example.com', 'rtmp://', 'rtmp://user:pass@host'])
    assert.throws(() => encoder.destination(url, 'abc'))
  assert.throws(() => encoder.destination('rtmp://host', ''))
  for (const [quality, gop] of [
    ['720p30', 60],
    ['1080p30', 60],
    ['1080p60', 120],
  ]) {
    const args = encoder.args({ quality, key: 'abc', server: 'rtmp://localhost/live' })
    assert.equal(args[args.indexOf('-g') + 1], String(gop))
  }
})
test('Break hides both sources and camera mode fills the frame', () => {
  const calls = []
  const ctx = new Proxy(
    {},
    {
      get:
        (_, key) =>
        (...args) =>
          calls.push([key, ...args]),
    },
  )
  const camera = { videoWidth: 1920, videoHeight: 1080 }
  const media = { screen: { ...camera }, camera }
  paint(ctx, media, { scene: 'break' })
  assert(!calls.some(([name]) => name === 'drawImage'))
  paint(ctx, media, { scene: 'camera' })
  assert.deepEqual(
    calls.filter(([name]) => name === 'drawImage'),
    [['drawImage', camera, -640, -360, 1280, 720]],
  )
})
test('Ultrawide sources fit without clipping or fill by cropping', () => {
  const screen = { videoWidth: 3440, videoHeight: 1440 }
  const calls = []
  const ctx = {
    fillRect() {},
    drawImage(...args) {
      calls.push(args)
    },
  }
  paint(ctx, { screen }, { scene: 'screen', fill: false })
  paint(ctx, { screen }, { scene: 'screen', fill: true })
  assert.equal(calls[0][3], 1280)
  assert.deepEqual(calls[1], [screen, -220, 0, 1720, 720])
  // Without a choice, such a screen fills by itself, so there are no bars.
  const width = (of, options) => {
    calls.length = 0
    paint(ctx, { screen: of }, { scene: 'screen', fill: null, ...options })
    return calls[0][3]
  }
  assert.equal(width(screen, { kind: 'game' }), 1720)
  assert.equal(width(screen, { kind: 'show' }), 1720)
  assert.equal(width(screen, { kind: 'show', fill: false }), 1280)
  assert.equal(width({ videoWidth: 1920, videoHeight: 1200 }, { kind: 'game' }), 1152)
})

test('Digital zoom enlarges the cropped camera image and preserves its centre', () => {
  let image
  const ctx = new Proxy(
    {
      drawImage(...args) {
        image = args
      },
    },
    { get: (target, key) => target[key] || (() => {}) },
  )
  const camera = { videoWidth: 1920, videoHeight: 1080 }
  for (const [zoom, expected] of [
    [0.5, 1],
    [1.5, 1.5],
    [3, 3],
    [8, 3],
  ]) {
    paint(ctx, { camera }, { scene: 'camera', zoom })
    assert.deepEqual(image, [
      camera,
      -640 * expected,
      -360 * expected,
      1280 * expected,
      720 * expected,
    ])
  }
})

test('Someone beside the middle of their camera can be moved, with or without mirroring', () => {
  const left = (options) => {
    let x = 0,
      flip = 1
    const known = {
      translate: (dx) => (x += dx),
      scale: (sx) => (flip = sx),
      drawImage: (_, dx, dy, w) => (known.at = x + (flip < 0 ? -(dx + w) : dx)),
    }
    const ctx = new Proxy(known, { get: (target, key) => target[key] || (() => {}) })
    paint(ctx, { camera: { videoWidth: 1920, videoHeight: 1080 } }, { scene: 'camera', ...options })
    return known.at
  }
  for (const mirror of [true, false]) {
    assert.equal(left({ mirror, zoom: 2 }), -640)
    assert.equal(left({ mirror, zoom: 2, cameraX: 1 }), 0, 'The edge never shows')
    assert.equal(left({ mirror, zoom: 2, cameraX: 0 }), -1280)
    assert.equal(left({ mirror, zoom: 1 }), 0)
    assert.equal(left({ mirror, zoom: 1, cameraX: 0 }), -640, 'It grows to make room')
  }
})

test('Losing a source only interrupts viewers who would see nothing', () => {
  assert.equal(sceneAfterLoss('camera', 'screen', true, true), 'screen')
  assert.equal(sceneAfterLoss('camera', 'mix', true, true), 'mix')
  assert.equal(sceneAfterLoss('camera', 'camera', true, true), 'break')
  assert.equal(sceneAfterLoss('screen', 'mix', false, true), 'break')
  assert.equal(sceneAfterLoss('screen', 'mix', false, false), 'intro')
  assert.equal(sceneAfterLoss('mic', 'mix', true, true), 'mix')
  assert.equal(sceneAfterLoss('camera', 'break', false, true), 'break')
})

import { platforms, platformFor, preflight } from '../app/media/platforms.mjs'
test('Platform presets are valid and respect their bitrate limit', () => {
  for (const [id, { server, maxKbps }] of Object.entries(platforms)) {
    if (!server) continue
    assert.equal(platformFor(server), id)
    const args = encoder.args({ quality: '1080p60', key: 'abc', server, maxKbps })
    assert.equal(args[args.indexOf('-b:v') + 1], id === 'twitch' ? '6000k' : '8000k')
  }
  assert.equal(platformFor('rtmp://example.com/live'), 'custom')
})
test('Preflight warns about a silent microphone', () => {
  const state = { active: { screen: true }, scene: 'mix', micLevel: 90, soundLevel: 65 }
  assert.equal(preflight(state).find((c) => c.fix === 'mic').ok, false)
  state.active.mic = true
  assert(preflight(state).every((c) => c.ok))
  assert(preflight({ ...state, micLevel: 0 }).some((c) => !c.ok))
})
