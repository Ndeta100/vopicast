import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import createRemote from '../desktop/assistant/remote.cjs'

function say(pipe, message) {
  return new Promise((resolve) => {
    let text = ''
    const socket = net.connect(pipe, () => socket.write(JSON.stringify(message) + '\n'))
    socket.on('data', (data) => (text += data))
    socket.on('error', () => resolve('refused'))
    socket.on('close', () => resolve(text && JSON.parse(text)))
  })
}

test('Only a program with the current pass can control the studio', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'vopicast-remote-'))
  const file = path.join(folder, 'control.json')
  const ran = []
  const remote = createRemote(folder, async (...args) => (ran.push(args), { ok: true, note: 'ok' }))
  try {
    await remote.start()
    const { pipe, token } = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const wrong of ['', undefined, 'x'.repeat(token.length)])
      assert.equal(await say(pipe, { token: wrong, name: 'end' }), '')
    assert.equal(ran.length, 0)
    assert.deepEqual(await say(pipe, { token, name: 'scene', input: { a: 1 } }), {
      ok: true,
      note: 'ok',
    })
    assert.deepEqual(ran, [['scene', { a: 1 }]])
    remote.stop()
    assert(!fs.existsSync(file))
    assert.equal(await say(pipe, { token, name: 'scene' }), 'refused')
  } finally {
    remote.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
