import test from 'node:test'
import assert from 'node:assert/strict'
import { realDevice } from '../app/media/devices.mjs'

const mic = (deviceId, groupId) => ({ kind: 'audioinput', deviceId, groupId })

test('finds the real microphone behind the Windows default', () => {
  const known = [mic('default', 'g1'), mic('headset', 'g1'), mic('laptop', 'g2')]
  assert.equal(realDevice({ deviceId: 'laptop', groupId: 'g2' }, known), 'laptop')
  assert.equal(realDevice({ deviceId: 'default', groupId: 'g1' }, known), 'headset')
})
test('does not guess when more than one microphone matches', () => {
  const known = [mic('one', 'g1'), mic('two', 'g1')]
  assert.equal(realDevice({ deviceId: 'default', groupId: 'g1' }, known), '')
  assert.equal(realDevice({ deviceId: 'default' }, known), '')
})
