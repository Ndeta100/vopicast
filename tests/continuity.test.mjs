import test from 'node:test'
import assert from 'node:assert/strict'
import { Timeline } from '../desktop/output/continuity.cjs'
import { flvHeader, audioTag, videoTag, join } from '../app/media/flv.mjs'

test('switches split FLV packets on one monotonic timeline across 24-bit wrap', async () => {
  const stream = new Timeline()
  const buffers = []
  stream.on('data', (chunk) => buffers.push(chunk))
  const before = join([flvHeader(), videoTag(0xffffff, true, new Uint8Array([5]))])
  for (const byte of before) stream.write(Buffer.from([byte]))
  stream.switchSource()
  stream.end(join([flvHeader(), audioTag(0, new Uint8Array([1]))]))
  await new Promise((resolve) => stream.once('end', resolve))
  assert.equal(buffers.length, 3)
  assert.equal(buffers[2].readUIntBE(4, 3), 33)
  assert.equal(buffers[2][7], 1)
})
test('rejects invalid producer headers', async () => {
  const stream = new Timeline()
  const failed = new Promise((resolve) => stream.once('error', resolve))
  stream.end(Buffer.alloc(13))
  assert.match((await failed).message, /header/)
})
