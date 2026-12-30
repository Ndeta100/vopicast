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

import { PassThrough } from 'node:stream'
import { recordingBranch } from '../desktop/output/broadcaster.cjs'

test('a stalled takeover recording releases its queue without pausing the publisher', async () => {
  const source = new PassThrough()
  const recording = recordingBranch(source, 64)
  let overflows = 0,
    delivered = 0
  recording.on('overflow', () => overflows++)
  source.on('data', (data) => {
    delivered += data.length
  })
  const closed = new Promise((resolve) => recording.once('close', resolve))
  for (let i = 0; i < 100; i++) source.write(Buffer.alloc(16))
  await closed
  assert.equal(overflows, 1)
  assert.equal(delivered, 1600)
  assert.equal(source.listenerCount('data'), 1)
  assert.equal(source.isPaused(), false)
  source.end()
})

test('takeover can buffer the beginning until the second file opens', async () => {
  const source = new PassThrough()
  const copy = recordingBranch(source, 64)
  source.write('first')
  const chunks = []
  copy.on('data', (chunk) => chunks.push(chunk))
  source.write('second')
  copy.end()
  await new Promise((resolve) => copy.once('end', resolve))
  assert.equal(Buffer.concat(chunks).toString(), 'firstsecond')
  source.end()
})

test('the live stream does not change the times in the recording beside it', async () => {
  const picture = (ms) => {
    const tag = Buffer.alloc(20)
    tag[0] = 9
    tag.writeUIntBE(5, 1, 3)
    tag.writeUIntBE(ms, 4, 3)
    tag[11] = 0x27
    tag[12] = 1
    tag.writeUInt32BE(16, 16)
    return tag
  }
  const header = Buffer.from([0x46, 0x4c, 0x56, 1, 5, 0, 0, 0, 9, 0, 0, 0, 0])
  const live = new Timeline()
  live.resume()
  live.write(Buffer.concat([header, picture(6000)]))
  live.switchSource()
  const source = new PassThrough()
  const copy = recordingBranch(source)
  source.pipe(live, { end: false })
  for (const bytes of [header, picture(0), picture(33), picture(66)]) source.write(bytes)
  // The file opens only after the live side has had them.
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert(live.latest > 6000)
  const saved = copy.read()
  const times = [0, 1, 2].map((i) => saved.readUIntBE(13 + i * 20 + 4, 3))
  assert.deepEqual(times, [0, 33, 66])
  copy.destroy()
})
