import assert from 'node:assert/strict'
import test from 'node:test'
import { describeMic, isCameraMic, micName, pluggedIn } from '../app/media/microphones.mjs'

const mic = (deviceId, label, groupId = deviceId) => ({
  kind: 'audioinput',
  ...{ deviceId, label, groupId },
})
const camera = {
  kind: 'videoinput',
  deviceId: 'cam',
  label: 'Lorgar Rapax (1d6b:0102)',
  groupId: 'x',
}
const webcam = mic('web', 'Microphone (Lorgar Rapax microphone) (1d6b:0102)')
const headset = mic('head', 'Microphone (fifine Headset) (3142:0080)')
const roles = [mic('default', 'Default - ' + webcam.label, 'web'), mic('communications', 'x')]

test('Names are the ones people know', () => {
  assert.equal(micName('Default - Microphone (Blue Yeti) (046d:0ab7)'), 'Blue Yeti')
  assert.equal(micName('Headset'), 'Headset')
  assert.equal(micName(''), 'Microphone')
})
test('A webcam microphone is recognized by its name or by its device', () => {
  const all = [...roles, webcam, headset, camera]
  assert(isCameraMic(webcam, all))
  assert(!isCameraMic(headset, all))
  assert(isCameraMic(mic('a', 'Microphone (USB Audio)', 'x'), all))
  assert(!isCameraMic(mic('b', 'Microphone (USB Audio)'), all))
  assert(!isCameraMic(mic('c', 'Microphone'), all), 'A word every device has says nothing')
})
test('Says which one is in use and only names a better one when it is a webcam', () => {
  const all = [...roles, webcam, headset, camera]
  const seen = describeMic({ deviceId: 'web' }, all)
  assert.deepEqual(seen, {
    name: 'Lorgar Rapax microphone',
    camera: true,
    better: { deviceId: 'head', name: 'fifine Headset' },
  })
  assert.equal(describeMic({ deviceId: 'web' }, [...roles, webcam, camera]).better, null)
  assert.equal(describeMic({ deviceId: 'head' }, all).better, null)
  // The device behind the Windows default is not always known, but its name is.
  assert.equal(describeMic({ deviceId: '', label: roles[0].label }, all).camera, true)
})
test('Offers what was plugged in, and nothing that was there or only pretends', () => {
  const before = ['web']
  const now = [...roles, webcam, headset, camera]
  assert.deepEqual(pluggedIn(before, now, 'web'), { deviceId: 'head', name: 'fifine Headset' })
  assert.equal(pluggedIn(null, now, 'web'), null)
  assert.equal(pluggedIn(['web', 'head'], now, 'web'), null)
  assert.equal(pluggedIn(before, now, 'head'), null)
  for (const label of ['CABLE Output (VB-Audio Virtual Cable)', 'Headset (AirPods Hands-Free)'])
    assert.equal(pluggedIn(before, [webcam, mic('new', label)], 'web'), null)
  assert.equal(pluggedIn([], [webcam, camera], ''), null)
})
