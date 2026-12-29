import test from 'node:test'
import assert from 'node:assert/strict'
import * as layouts from '../app/media/layouts.mjs'
import { paint, sceneAfterLoss } from '../app/media/scene.mjs'
import { describe, perform } from '../app/studio/actions.mjs'
import { defaults, restore } from '../app/studio/options.mjs'

const camera = { kind: 'camera', x: 3, y: 5, w: 45, h: 90 }
const scene = (extra) => ({
  ...{ id: 'my-a1', name: 'Mine', background: '#101828', pieces: [camera] },
  ...extra,
})

test('A scene from storage or the assistant always stays inside the picture', () => {
  const wild = [
    { kind: 'camera', x: 95, y: -20, w: 300, h: 'x' },
    { kind: 'screen', x: 90, y: 90, w: 50, h: 50 },
    { kind: 'text', x: 0, y: 0, w: 50, h: 10, text: '  ' },
    { kind: 'website', x: 0, y: 0, w: 50, h: 10 },
    { kind: 'camera', shape: 'Circle', x: 80, y: 80, w: 90, h: 5 },
    null,
  ]
  const { pieces } = layouts.tidyScene(scene({ pieces: wild }))
  assert.equal(pieces.length, 3)
  for (const { x, y, w, h } of pieces) assert(x >= 0 && y >= 0 && x + w <= 100.1 && y + h <= 100.1)
  const round = pieces[2]
  assert(Math.abs(round.w * 16 - round.h * 9) < 1, 'A circle must be round')
  assert.equal(layouts.tidyScene(scene({ name: ' ' })), null)
  assert.equal(layouts.tidyScene(scene({ id: 'intro' })), null, 'Built-in scenes are not replaced')
  assert.equal(layouts.tidyScene(scene({ background: 'url(x)' })).background, 'Tide')
  assert.deepEqual(restore({ quality: '1080p30', custom: 'broken' }).custom, [])
  assert.equal(restore({ quality: '1080p30', custom: [scene()] }).custom[0].name, 'Mine')
})

test('Pieces are drawn where they were placed, back to front', () => {
  const calls = []
  const ctx = new Proxy(
    { measureText: (text) => ({ width: text.length * 10 }) },
    { get: (own, key) => own[key] || ((...args) => calls.push([key, ...args])), set: () => true },
  )
  const video = { videoWidth: 1920, videoHeight: 1080 }
  const custom = [
    layouts.tidyScene(
      scene({
        pieces: [
          { kind: 'screen', x: 0, y: 0, w: 50, h: 50 },
          { kind: 'text', x: 10, y: 60, w: 50, h: 10, text: 'Hello' },
        ],
      }),
    ),
  ]
  paint(ctx, { screen: video, camera: { ...video } }, { scene: 'my-a1', custom })
  const drawn = calls.filter(([name]) => ['drawImage', 'fillText'].includes(name))
  assert.deepEqual(drawn[0], ['drawImage', video, 0, 0, 640, 360])
  assert.deepEqual(drawn[1].slice(0, 3), ['fillText', 'Hello', 128])
  assert.equal(drawn.length, 2, 'A camera that is not part of the scene stays hidden')
})

test('Dragging snaps to nearby lines only', () => {
  assert.deepEqual(layouts.snap(24.4, 50, [0, 50, 100]), { value: 25, line: 50 })
  assert.deepEqual(layouts.snap(10, 20, [0, 50, 100]), { value: 10, line: null })
})

test('The assistant can make, change, show and delete own scenes', async () => {
  const saved = []
  const deleted = []
  const studio = (extra) => ({
    ...{ options: { ...defaults, custom: saved }, active: {}, muted: {}, scene: 'intro' },
    ...{ live: '', recording: '', chat: 'off', available: () => true, confirm: async () => false },
    saveScene: (next) => {
      const i = saved.findIndex(({ id }) => id === next.id)
      if (i < 0) saved.push(next)
      else saved[i] = next
      return true
    },
    deleteScene: (id) => deleted.push(id),
    selectScene: (id) => (shown = id),
    ...extra,
  })
  let shown
  const input = { name: 'Interview', replaces: '', background: 'Iris', pieces: [camera] }
  assert((await perform('save_scene', input, studio())).ok)
  assert.equal((await perform('save_scene', input, studio())).ok, false, 'Names stay unique')
  const change = { ...input, replaces: 'interview', name: 'Talk', background: 'Tide' }
  assert((await perform('save_scene', change, studio())).ok)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].name, 'Talk')
  assert((await perform('change_scene', { scene: 'my_scene', name: 'talk' }, studio())).ok)
  assert.equal(shown, saved[0].id)

  const onAir = { scene: saved[0].id, live: 'Sending' }
  const state = describe(studio(onAir))
  assert.equal(state.my_scene_showing, 'Talk')
  assert.equal(state.my_scenes[0].pieces[0].kind, 'camera')
  const refused = await perform('save_scene', { ...change, replaces: 'Talk' }, studio(onAir))
  assert.match(refused.note, /said no/, 'Viewers must not see a change without a yes')
  assert.equal((await perform('delete_scene', { name: 'Talk' }, studio())).ok, false)
  assert.deepEqual(deleted, [])
  await perform('delete_scene', { name: 'Talk' }, studio({ confirm: async () => true }))
  assert.equal(deleted.length, 1)

  const hidden = [
    { kind: 'text', x: 5, y: 5, w: 30, h: 10, text: 'Hi' },
    { ...camera, x: 0, y: 0 },
  ]
  const warned = await perform('save_scene', { ...input, name: 'B', pieces: hidden }, studio())
  assert.match(warned.note, /camera covers 100% of text/)
})

test('An own scene is left alone when a source it lacks is lost', () => {
  assert.equal(sceneAfterLoss('camera', 'my-a1', true, true), 'my-a1')
  assert.equal(sceneAfterLoss('camera', 'my-a1', false, true), 'break')
})
