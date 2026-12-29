import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { videoOf } from '../app/chat/youtube.mjs'
import { shared } from '../app/media/engine.mjs'
import { picturesIn, tidyPiece, tidyScene } from '../app/media/layouts.mjs'
import { preflight, upload } from '../app/media/platforms.mjs'
import { nextSong, tidySongs } from '../app/studio/songs.mjs'
import { defaults, restore } from '../app/studio/options.mjs'
import { sceneFor } from '../app/studio/scenes.mjs'
import createVault from '../desktop/accounts/destination.cjs'

const plain = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (text) => Buffer.from(text),
  decryptStringAsync: async (data) => ({ result: data.toString() }),
}
test('Each platform keeps its own key', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vopicast-vault-'))
  const vault = createVault(dir, plain)
  const [one, two] = ['rtmps://one.example/app', 'rtmps://two.example/app']
  assert.deepEqual(await vault.servers(), [])
  // As version 0.2 wrote it.
  fs.writeFileSync(path.join(dir, 'destination.bin'), JSON.stringify({ server: one, key: 'first' }))
  assert.equal((await vault.resolve({ saved: true, server: one })).key, 'first')
  await vault.save({ server: two, key: 'second' })
  assert.deepEqual(await vault.servers(), [two, one], 'The last one used comes first')
  assert.equal((await vault.resolve({ saved: true, server: one })).key, 'first')
  await vault.save({ server: one, key: 'newer' })
  assert.equal((await vault.resolve({ saved: true, server: one })).key, 'newer')
  await vault.clear(two)
  assert.deepEqual(await vault.servers(), [one])
  await assert.rejects(vault.resolve({ saved: true, server: two }))
  fs.rmSync(dir, { recursive: true })
})
test('Upload speed counts one encode for each shape', () => {
  const need = (...ids) =>
    upload(
      ids.map((platform) => ({ platform })),
      { ...defaults, quality: '1080p60' },
    )
  assert.equal(need('youtube'), 8.2)
  assert.equal(need('twitch', 'youtube'), 12.4, 'Both get what Twitch accepts')
  assert.equal(need('youtube', 'tiktok'), 12.9)
})
test('The second picture shows the same moment', () => {
  const own = tidyScene({ id: 'my-one', name: 'One', pieces: [{ kind: 'camera' }] })
  const options = { ...defaults, custom: [own] }
  assert.equal(sceneFor(options, 'break', true), 'break')
  assert.equal(sceneFor(options, 'duo', true), 'mix')
  assert.equal(sceneFor(options, 'my-one', true), 'mix')
  assert.equal(sceneFor(options, 'my-one', false), 'my-one')
})
test('Songs take turns, and shuffle plays each one once', () => {
  const songs = tidySongs(['aaaa', 'bbbb', 'cccc'].map((id) => ({ id, name: id })))
  assert.equal(nextSong(songs, '', false, []), 'aaaa')
  assert.equal(nextSong(songs, 'cccc', false, []), 'aaaa')
  const played = []
  let now = ''
  const heard = [1, 2, 3].map(() => (now = nextSong(songs, now, true, played)))
  assert.equal(new Set(heard).size, 3)
  assert.notEqual(nextSong(songs, now, true, played), now, 'Never the same twice in a row')
  assert.equal(nextSong(songs.slice(0, 1), 'aaaa', true, []), 'aaaa')
  assert.equal(nextSong([], '', true, []), '')
  assert.deepEqual(tidySongs([{ id: '../x', name: 'a' }, null]), [])
})
test('A picture in a scene needs a real picture', () => {
  assert.equal(tidyPiece({ kind: 'picture' }), null)
  assert.equal(tidyPiece({ kind: 'picture', picture: '../../logo' }), null)
  const scene = tidyScene({
    ...{ id: 'my-one', name: 'One' },
    pieces: [{ kind: 'picture', picture: 'pabc123' }, { kind: 'camera' }],
  })
  assert.deepEqual(picturesIn([scene]), ['pabc123'])
  assert.equal(restore({ ...defaults, custom: [scene] }).custom[0].pieces[0].picture, 'pabc123')
})
test('YouTube chat is found from any stream link', () => {
  const id = 'dQw4w9WgXcQ'
  for (const link of [
    `https://youtu.be/${id}`,
    `https://www.youtube.com/watch?v=${id}&t=1`,
    `youtube.com/live/${id}?si=x`,
    `https://studio.youtube.com/video/${id}/livestreaming`,
  ])
    assert.equal(videoOf(link), id, link)
  for (const text of ['vopicast', 'https://example.com/watch?v=' + id, 'https://youtu.be/', ''])
    assert.equal(videoOf(text), '', text)
})
test('Viewers are told apart from notifications', () => {
  const look = (more) =>
    preflight({
      ...{ active: { screen: true, mic: true, sound: 'app' }, scene: 'mix', sceneName: 'x' },
      ...{ micLevel: 1, soundLevel: 1, platform: 'twitch', kind: 'game', whole: true, ...more },
    }).at(-1)
  assert.match(look({ gameOpen: true, soundState: 'on' }).text, /only your game\.$/)
  assert.match(look({ soundState: 'waiting' }).text, /once it fills/)
  assert.equal(look({ gameOpen: true, soundState: 'failed' }).fix, 'allSound')
  assert.match(look({ active: { screen: true, sound: 'all' } }).text, /notifications/)
})
test('The slowest stream decides the quality, and a clip never does', () => {
  assert.equal(shared([{ kbps: 16000, clip: true }]), 16000)
  assert.equal(shared([{ kbps: 16000, clip: true }, { kbps: 10000 }]), 10000)
  const both = [{ kbps: 10000 }, { kbps: 8000, live: true }, { kbps: 6000, live: true }]
  assert.equal(shared(both), 6000)
  assert.equal(shared([]), undefined)
})
