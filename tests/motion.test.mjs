import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { tidyScene } from '../app/media/layouts.mjs'
import { motionAt, motions, wander } from '../app/media/motion.mjs'
import { holdFor, isVideo } from '../app/media/moving.mjs'
import { sceneMoves } from '../app/media/scene.mjs'
import { chooseTransition, lengthOf, transitions } from '../app/media/transitions.mjs'
import { defaults, restore } from '../app/studio/options.mjs'
import { createUsage } from '../desktop/usage.cjs'

test('Automatic picks a transition that fits, and a hurry always cuts', () => {
  assert.equal(chooseTransition('intro', 'mix'), 'Sweep')
  assert.equal(chooseTransition('mix', 'camera'), 'Zoom')
  assert.equal(chooseTransition('mix', 'duo'), 'Fade')
  assert.equal(chooseTransition('mix', 'mix'), 'Cut')
  assert.equal(chooseTransition('', 'mix'), 'Cut')
  assert.equal(chooseTransition('mix', 'duo', { transition: 'Slide' }), 'Slide')
  assert.equal(chooseTransition('mix', 'duo', { transition: 'nonsense' }), 'Fade')
  for (const transition of transitions)
    assert.equal(chooseTransition('mix', 'break', { transition, quick: true }), 'Cut')
  assert.equal(lengthOf('Cut'), 0)
  for (const name of transitions.slice(1, -1)) assert(lengthOf(name) > 0 && lengthOf(name) < 700)
})

test('Movement stays small, stops when still, and never shows an edge', () => {
  for (let now = 0; now < 60000; now += 333) {
    for (const motion of motions) {
      const { x, y, s, inside } = motionAt(motion, now)
      assert(Math.abs(x) <= 8 && Math.abs(y) <= 8 && s >= 1 && s < 1.05 && inside >= 1)
      assert.deepEqual(motionAt(motion, now, true), { x: 0, y: 0, s: 1, inside: 1 })
    }
    const { s, x, y } = wander(now)
    assert(x <= 0 && y <= 0 && x + s >= 1 && y + s >= 1)
  }
})

test('Only pictures, words and boxes can move, and only in known ways', () => {
  const piece = { x: 0, y: 0, w: 50, h: 50, shape: 'Square', text: 'Hi', color: '#ffffff' }
  const motionOf = (kind, motion) =>
    tidyScene({ id: 'my-a', name: 'A', pieces: [{ ...piece, kind, motion }] }).pieces[0].motion
  assert.equal(motionOf('text', 'Float'), 'Float')
  assert.equal(motionOf('text', 'None'), undefined)
  assert.equal(motionOf('text', 'Explode'), undefined)
  assert.equal(motionOf('camera', 'Float'), undefined)
})

test('Scenes are only drawn again and again when something in them moves', () => {
  const custom = (motion) => [
    { id: 'own', name: 'Own', pieces: [{ kind: 'text', text: 'Hi', ...(motion && { motion }) }] },
  ]
  const moves = (extra) => sceneMoves({ ...defaults, ...extra })
  assert.equal(moves({ scene: 'intro' }), true)
  assert.equal(moves({ scene: 'intro', cardMotion: false }), false)
  assert.equal(moves({ scene: 'own', custom: custom() }), false)
  assert.equal(moves({ scene: 'own', custom: custom('Pulse') }), true)
})

test('Animations keep a sane speed and only plain video files count', () => {
  assert.equal(holdFor(0), 100)
  assert.equal(holdFor(40000), 40)
  assert.equal(holdFor(9e9), 10000)
  assert.equal(isVideo('video/mp4'), true)
  assert.equal(isVideo('video/x-msvideo'), false)
})

test('New settings survive a restart and broken ones fall back', () => {
  const saved = { ...defaults, pictures: [{ id: 'p1', name: 'Dunk' }] }
  const kept = restore({ ...saved, titlePicture: 'p1', transition: 'Zoom', aboutMe: 'Hi' })
  assert.deepEqual([kept.titlePicture, kept.transition, kept.aboutMe], ['p1', 'Zoom', 'Hi'])
  const broken = restore({ ...saved, titlePicture: 'gone', transition: 7, freeHands: 'yes' })
  assert.deepEqual([broken.titlePicture, broken.transition], ['', 'Automatic'])
  assert.equal(broken.freeHands, false)
})

test('The PC check answers, leaves out what Windows does not say, and lets its helper go', async () => {
  let ended = 0
  const start = () => {
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.stdin = Object.assign(new EventEmitter(), {
      write: () => setTimeout(() => child.stdout.emit('data', '42.5\r\n')),
      end: () => ended++,
    })
    return child
  }
  const usage = createUsage(process.execPath, start)
  assert.equal(await usage.now(), null)
  await new Promise((resolve) => setTimeout(resolve, 120))
  const { cpu, gpu } = await usage.now()
  assert(cpu >= 0 && cpu <= 100)
  assert.equal(gpu, 42.5)
  usage.stop()
  assert.equal(ended, 1)
  const without = createUsage('/no/such/program', () => assert.fail('must not start'))
  await without.now()
  await new Promise((resolve) => setTimeout(resolve, 120))
  assert.equal((await without.now()).gpu, -1)
  without.stop()
})
