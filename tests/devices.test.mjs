import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeName, realDevice } from '../app/media/devices.mjs'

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

test('native capture finds the chosen microphone by its Windows name', () => {
  const named = (deviceId, groupId, label) => ({ ...mic(deviceId, groupId), label })
  const known = [
    named('default', 'g1', 'Default - Microphone (USB Audio) (046d:0825)'),
    named('communications', 'g2', 'Communications - Headset (Buds)'),
    named('usb', 'g1', 'Microphone (USB Audio) (046d:0825)'),
    named('buds', 'g2', 'Headset (Buds)'),
  ]
  assert.equal(nativeName('', known), '')
  assert.equal(nativeName('default', known), '')
  assert.equal(nativeName('usb', known), 'Microphone (USB Audio)')
  assert.equal(nativeName('communications', known), 'Headset (Buds)')
  // Never fall back to another microphone without saying so.
  assert.equal(nativeName('unplugged', known), null)
})
