import test from 'node:test'
import assert from 'node:assert/strict'
import { frameOf, heightOf } from '../app/media/frame.mjs'
import * as layouts from '../app/media/layouts.mjs'
import { logoBox } from '../app/media/overlay.mjs'
import { platformFor, platforms, preflight } from '../app/media/platforms.mjs'
import { fills, screenBox, tallBoxes, view } from '../app/media/scene.mjs'
import { perform } from '../app/studio/actions.mjs'
import { defaults, pictureOf, restore } from '../app/studio/options.mjs'
import { sceneOrder } from '../app/studio/scenes.mjs'

const game = { videoWidth: 1920, videoHeight: 1080 }

test('Every quality has the right shape, and a tall picture never exceeds what phones take', () => {
  assert.deepEqual([1280, 1920, 720, 1080].map(heightOf), [720, 1080, 1280, 1920])
  for (const quality of ['720p30', '1080p30', '1080p60']) {
    const { width, fps, rate } = pictureOf({ quality, tall: true })
    assert.equal(heightOf(width) / width, 16 / 9)
    assert.equal(fps, 30)
    assert(rate * 1000 <= platforms.tiktok.maxKbps)
  }
  assert.equal(pictureOf({ quality: '1080p60', tall: false }).fps, 60)
})

test('A tall picture shows the camera above the game, with the middle of the game in view', () => {
  const options = { ...defaults, tall: true }
  const box = screenBox(options, true, game)
  assert(fills(options, game))
  assert(!fills({ ...options, kind: 'show' }, game), 'Text at the side of a screen matters')
  const { x, y, w, h } = view(game, options, box)
  assert(w >= box.w && h >= box.h, 'No gaps')
  assert.equal(x + w / 2, 360)
  assert.equal(y + h / 2, box.y + box.h / 2)
  assert.equal(box.y + box.h, frameOf(options).h, 'No empty space at the bottom')
  for (const layout of ['stack', 'float'])
    for (const fill of [true, false])
      for (const screen of [game, { videoWidth: 3440, videoHeight: 1440 }]) {
        const { game: a, camera: b } = tallBoxes({ ...options, fill, tallLayout: layout }, screen)
        if (layout === 'stack') assert.equal(a.h + b.h, 1280)
        assert(b.y >= 0 && b.y + b.h <= 1280)
      }
  assert(!sceneOrder('game', true).includes('duo'))
  assert(sceneOrder('game', false).includes('duo'))
})

test('Logo stays clear of the buttons and comments of a phone app', () => {
  const place = (logoCorner) =>
    logoBox({ tall: true, logoCorner, logoSize: 100 }, { width: 10, height: 10 })
  assert.equal(place('Top right').x, 720 - 32 - 100)
  assert(place('Top left').y >= 130)
  assert(place('Bottom left').y + 100 <= 1000)
})

test('Own scenes belong to the picture they were made for', () => {
  const round = { kind: 'camera', shape: 'Circle', x: 0, y: 0, w: 50, h: 5 }
  const make = (tall) =>
    layouts.tidyScene({ id: 'my-' + (tall ? 't' : 'w'), name: 'S' + tall, tall, pieces: [round] })
  const custom = [make(true), make(false)]
  const [piece] = custom[0].pieces
  assert(Math.abs(piece.w * 720 - piece.h * 1280) < 100, 'A circle must be round')
  assert.deepEqual(
    layouts.fitting({ custom, tall: true }).map(({ id }) => id),
    ['my-t'],
  )
  assert.equal(restore({ quality: '1080p30', custom }).tall, false)
  assert.equal(restore({ quality: '1080p30', custom }).custom[0].tall, true)
  for (const { name, pieces } of layouts.tallTemplates)
    for (const { x, y, w, h } of pieces) assert(x + w <= 100.1 && y + h <= 100.1, name)
})

test('TikTok is recognized, and Go live says when the picture has the wrong shape', () => {
  assert.equal(platformFor('rtmp://push-rtmp.tiktokcdn.com/stage'), 'tiktok')
  assert.equal(platformFor('rtmp://example.com/tiktok'), 'custom')
  const first = (platform, tall) =>
    preflight({ active: { mic: true }, scene: 'intro', sceneName: 'Soon', platform, tall })[0].fix
  assert.equal(first('tiktok', false), 'tall')
  assert.equal(first('tiktok', true), undefined)
  assert.equal(first('twitch', true), 'wide')
  assert.equal(first('custom', true), undefined)
})

test('The assistant can switch the picture, but not while it is being sent', async () => {
  let options = { ...defaults, tall: false }
  const studio = {
    options,
    active: {},
    available: () => true,
    update: (patch) => (options = { ...options, ...patch }),
  }
  const ask = (live) =>
    perform('change_setting', { setting: 'tall_picture', value: 'on' }, { ...studio, live })
  assert.equal((await ask('Sending')).ok, false)
  assert.equal(options.tall, false)
  assert.equal((await ask('')).ok, true)
  assert.equal(options.tall, true)
  const duo = await perform('change_scene', { scene: 'side_by_side' }, { ...studio, options })
  assert.equal(duo.ok, false)
})
