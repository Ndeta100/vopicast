import assert from 'node:assert/strict'
import test from 'node:test'
import { factsOf, pictureScene } from '../app/media/handover.mjs'
import { applyLens, lensOf, tidyLens } from '../app/media/lens.mjs'
import { cutsOut, hidesRoom, isPlain, lookOf, looks, strengths } from '../app/media/looks.mjs'
import {
  afterAlert,
  clock,
  linkAt,
  subsIn,
  tidyWidgets,
  timerShows,
} from '../app/media/widgets.mjs'
import { toAlert } from '../app/chat/twitch.mjs'
import { perform, settings } from '../app/studio/actions.mjs'
import { defaults, restore } from '../app/studio/options.mjs'

const quality = '1080p30'
test('A camera without a look is left alone, and each look is known by its name', () => {
  assert(isPlain(defaults))
  assert(isPlain({}))
  const { contrast, colour, warmth, tint } = strengths(defaults)
  assert.deepEqual([contrast, colour, warmth, tint], [1, 1, 0, 0])
  for (const [name, values] of Object.entries(looks))
    assert.equal(lookOf({ ...defaults, ...values }), name)
  assert.equal(lookOf({ ...defaults, camWarmth: 3 }), 'Own')
  assert.equal(strengths(looks['Black & white']).colour, 0)
})
test('Damaged settings cannot break the picture, and a hidden room stays hidden', () => {
  const odd = restore({
    ...{ quality, camContrast: 9999, camSharp: 'x', camBackground: 'constructor', camKey: 'red' },
    ...{ frameColor: 'url(x)', frameWidth: -4, goalEnd: 0, timerEnd: 1, links: [1, ' a ', ''] },
    lenses: { cam: { exposureTime: 100, focusMode: 'manual', evil: 1, whiteBalanceMode: 'x' } },
  })
  assert.equal(odd.camContrast, 50)
  assert.equal(odd.camSharp, 0)
  assert.equal(odd.camBackground, 'none')
  assert.equal(odd.camKey, defaults.camKey)
  assert.equal(odd.frameColor, 'theme')
  assert.equal(odd.frameWidth, 0)
  assert.equal(odd.goalEnd, 1)
  assert.equal(odd.timerEnd, 0)
  assert.deepEqual(odd.links, ['a'])
  assert.deepEqual(odd.lenses, { cam: { exposureTime: 100, focusMode: 'manual' } })
  assert.equal(restore({ quality, camBackground: 'blur' }).camBackground, 'blur')
  assert.deepEqual(tidyLens(null), {})
})
test('The takeover program never gets the camera of someone who hides their room', async () => {
  const track = { label: 'Cam (0123:4567)' }
  const media = { camera: { srcObject: { getVideoTracks: () => [track] } } }
  const facts = (camBackground) =>
    factsOf({
      ...{ media, active: { camera: true }, volume: () => 0, place: {}, micName: '' },
      options: { ...defaults, autoLight: false, scene: 'mix', camBackground },
    })
  assert.equal(facts('none').camera, 'Cam')
  for (const hidden of ['blur', 'remove', 'green']) {
    assert(hidesRoom({ camBackground: hidden }))
    assert.equal(facts(hidden).camera, '')
  }
  assert(cutsOut({ camBackground: 'green' }) && !cutsOut({ camBackground: 'blur' }))
  assert.equal(typeof pictureScene, 'function')
})
test('Only what a camera offers is shown and sent to it', async () => {
  const sent = []
  const track = {
    getCapabilities: () => ({
      ...{ exposureMode: ['continuous', 'manual'], exposureTime: { min: 3, max: 2047, step: 1 } },
      ...{ focusMode: ['manual'], focusDistance: { min: 0, max: 0 } },
    }),
    getSettings: () => ({ exposureMode: 'continuous', exposureTime: 250 }),
    applyConstraints: async ({ advanced: [set] }) => sent.push(set),
  }
  const parts = lensOf(track)
  assert.deepEqual(
    parts.map(({ mode, isAuto }) => [mode, isAuto]),
    [['exposureMode', true]],
  )
  await applyLens(track, { exposureMode: 'manual', exposureTime: 99999, focusDistance: 5 })
  assert.deepEqual(sent, [{ exposureMode: 'manual', exposureTime: 2047 }])
  // Automatic, so the fixed time is not sent along.
  await applyLens(track, { exposureMode: 'continuous', exposureTime: 100 })
  assert.deepEqual(sent.at(-1), { exposureMode: 'continuous' })
  // A camera that keeps reporting automatic does not undo what someone chose.
  const [chosen] = lensOf(track, { exposureMode: 'manual', exposureTime: 90 })
  assert.deepEqual([chosen.isAuto, chosen.values[0].value], [false, 90])
  assert.deepEqual(lensOf(undefined), [])
  assert.equal(await applyLens(undefined, { exposureTime: 3 }), true)
})
test('Goals count new subs once, and renewals, cheers and raids not at all', () => {
  const from = (id, more = {}) =>
    toAlert({ command: 'USERNOTICE', user: 'kim', tags: { 'msg-id': id, ...more } })
  assert.equal(subsIn(from('sub')), 1)
  assert.equal(subsIn(from('resub', { 'msg-param-cumulative-months': '1' })), 0)
  assert.equal(subsIn(from('subgift')), 1)
  assert.equal(subsIn(from('submysterygift', { 'msg-param-mass-gift-count': '1500' })), 1500)
  assert.equal(subsIn(from('raid')), 0)
  const now = { ...defaults, goalNow: 3 }
  assert.deepEqual(afterAlert(now, from('sub')), { latestWho: 'kim', goalNow: 4 })
  assert.deepEqual(afterAlert({ ...now, goalCounts: false }, from('sub')), { latestWho: 'kim' })
})
test('The countdown shows the time left, then zero for a minute', () => {
  assert.equal(clock(600000), '10:00')
  assert.equal(clock(61500), '1:02')
  assert.equal(clock(3600000), '1:00:00')
  assert.equal(clock(-5), '0:00')
  const running = { timerOn: true, timerEnd: 100000 }
  assert(timerShows(running, 159000) && !timerShows(running, 161000))
  assert(!timerShows({ ...running, timerOn: false }, 0))
  assert.equal(tidyWidgets({ timerEnd: Date.now() + 5000 }).timerEnd > 0, true)
  assert.equal(linkAt(['a', 'b'], 8000), 'b')
})
test('The assistant asks before it shows a hidden room to viewers', async () => {
  let asked = 0
  const changes = []
  const studio = (live, answer) => ({
    ...{ options: { ...defaults, camBackground: 'blur' }, active: { camera: true }, live },
    update: (patch) => changes.push(patch),
    confirm: async () => (asked++, answer),
  })
  const change = (value) => ({ setting: 'camera_background', value })
  assert.equal(
    (await perform('change_setting', change('as it is'), studio('Sending', false))).ok,
    false,
  )
  assert.deepEqual([asked, changes.length], [1, 0])
  assert.equal(
    (await perform('change_setting', change('remove'), studio('Sending', false))).ok,
    true,
  )
  assert.equal((await perform('change_setting', change('as_it_is'), studio('', false))).ok, true)
  assert.deepEqual([asked, changes.length], [1, 2])
  assert.equal(settings.countdown.parse('5').timerMinutes, 5)
  assert.equal(settings.countdown.parse('0'), null)
  assert.deepEqual(settings.camera_look.parse('vivid'), looks.Vivid)
})
