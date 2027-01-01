import test from 'node:test'
import assert from 'node:assert/strict'
import inventory from '../desktop/capture/inventory.cjs'
import { micFailure } from '../app/media/devices.mjs'

test('Windows inventory retains hybrid GPUs and Unicode capture names', () => {
  assert.deepEqual(
    inventory.parse('gpu Intel\r\ngpu T500\r\ngraphics-ok\r\ninput Mikrofon 🎙\r\ninputs-ok\r\n'),
    { graphics: ['Intel', 'T500'], inputs: ['Mikrofon 🎙'] },
  )
})
test('unavailable, incomplete and empty device lists stay distinct', () => {
  assert.deepEqual(inventory.parse('gpu Intel\ninputs-ok\n'), { graphics: null, inputs: [] })
  assert.deepEqual(inventory.parse('graphics-ok\n'), { graphics: [], inputs: null })
})
test('mic errors distinguish privacy, missing selections, busy inputs and interruptions', () => {
  assert.match(micFailure({ name: 'NotAllowedError' }), /Privacy/)
  assert.match(micFailure({ name: 'NotFoundError' }), /Sound/)
  assert.match(micFailure({ name: 'OverconstrainedError' }, 'old'), /Audio mixer/)
  assert.match(micFailure({ name: 'NotReadableError' }), /other audio apps/)
  assert.match(micFailure({ name: 'AbortError' }), /interrupted/)
})

import { candidates } from '../desktop/output/hardware.cjs'
test('rank real adapters while retaining probed fallbacks and manual preferences', () => {
  const hybrid = ['NVIDIA T500 Laptop GPU', 'Intel(R) Iris Xe Graphics']
  assert.equal(candidates('auto', hybrid)[0], 'h264_qsv')
  assert.equal(candidates('auto', ['AMD Radeon RX 7800 XT'])[0], 'h264_amf')
  assert.equal(candidates('h264_nvenc', hybrid)[0], 'h264_nvenc')
  assert.equal(candidates('auto', []).length, 4)
  assert.deepEqual(candidates('cpu', hybrid), [])
})
