import assert from 'node:assert/strict'
import test from 'node:test'
import twitchModule from '../desktop/accounts/twitch.cjs'
const { createTwitch, explain } = twitchModule

// Remembers in memory what the app writes encrypted to disk.
function memory(value) {
  return {
    value,
    read: async function () {
      if (!this.value) throw Error('Nothing saved')
      return structuredClone(this.value)
    },
    write: async function (next) {
      this.value = structuredClone(next)
    },
    clear: async function () {
      this.value = null
    },
  }
}
const answer = (data, status = 200) => ({ ok: status < 400, status, json: async () => data })
function service(answers) {
  const asked = []
  return {
    asked,
    request: async (address, options) => {
      asked.push({ address: String(address), body: String(options.body ?? '') })
      const next = answers.shift()
      if (next instanceof Error) throw next
      return next
    },
  }
}
const client = { id: 'testclientid' }
const flow = {
  verification_uri: 'https://www.twitch.tv/activate?device-code=A',
  user_code: 'ABCD',
  device_code: 'unit',
  expires_in: 30,
  interval: 5,
}
const token = { access_token: 'a1', refresh_token: 'r1', expires_in: 14000 }

test('Twitch sign-in keeps the tokens and the key away from the window', async () => {
  const safe = memory()
  const { asked, request } = service([
    answer(flow),
    answer({ status: 400, message: 'authorization_pending' }, 400),
    Error('No network'),
    answer(token),
    answer({ data: [{ id: '100', login: 'ann', display_name: 'Ann' }] }),
    answer({ data: [{ stream_key: 'live_1' }] }),
  ])
  const twitch = createTwitch({ client, safe, request })
  assert.deepEqual(await twitch.status(), { ready: true, channel: '' })
  const shown = await twitch.begin()
  assert.deepEqual(Object.keys(shown).sort(), ['code', 'interval', 'url'])
  assert.equal(await twitch.poll(), '', 'Not confirmed yet')
  assert.equal(await twitch.poll(), '', 'A lost connection does not end it')
  assert.equal(await twitch.poll(), 'Ann')
  assert.equal(twitch.login(), 'ann')
  assert.throws(() => twitch.destination(), 'Every stream asks for its key first')
  await twitch.prepare()
  assert.equal(twitch.destination().key, 'live_1')
  assert(!asked.some(({ body }) => /secret/.test(body)), 'A public app has no secret')
})
test('Only Twitch can be opened in the browser', async () => {
  for (const verification_uri of ['https://example.org/activate', 'https://www.twitch.tv/other']) {
    const { request } = service([answer({ ...flow, verification_uri })])
    await assert.rejects(createTwitch({ client, safe: memory(), request }).begin())
  }
})
test('A Twitch sign-in is renewed, and each renewal replaces the last one', async () => {
  const safe = memory({ id: '100', channel: 'Ann', access: 'old', refresh: 'r1', expires: 0 })
  const { asked, request } = service([
    answer({ access_token: 'a2', refresh_token: 'r2', expires_in: 14000 }),
    answer({ data: [{ stream_key: 'live_2' }] }),
  ])
  const twitch = createTwitch({ client, safe, request })
  assert.equal((await twitch.status()).channel, 'Ann')
  await twitch.prepare()
  assert.match(asked[0].body, /refresh_token=r1/)
  assert.equal(safe.value.refresh, 'r2')
  assert.equal(twitch.destination().key, 'live_2')
})
test('An ended Twitch sign-in says so, and a lost connection does not end it', async () => {
  const old = { id: '100', channel: 'Ann', access: 'old', refresh: 'r1', expires: 0 }
  const lost = memory(old)
  const offline = createTwitch({ client, safe: lost, ...service([Error('No network')]) })
  await assert.rejects(offline.prepare(), { reason: 'offline' })
  assert.equal(lost.value.refresh, 'r1')
  const ended = memory(old)
  const refused = createTwitch({ client, safe: ended, ...service([answer({}, 400)]) })
  await assert.rejects(refused.prepare(), { reason: 'expired' })
  assert.equal(ended.value, null)
  const removed = memory({ ...old, expires: Date.now() + 1e7 })
  const gone = createTwitch({ client, safe: removed, ...service([answer({}, 401)]) })
  await assert.rejects(gone.prepare(), { reason: 'expired' })
  assert.equal(removed.value, null, 'Access was removed on Twitch')
  const strict = createTwitch({
    ...{ client, safe: memory({ ...old, expires: Date.now() + 1e7 }) },
    ...service([answer({}, 403)]),
  })
  await assert.rejects(strict.prepare(), { reason: 'notReady' })
  assert.match(explain({ reason: 'expired' }), /Sign in again/)
})
test('Without an app of its own, Twitch offers the key instead', async () => {
  const twitch = createTwitch({ client: null, safe: memory() })
  assert.equal((await twitch.status()).ready, false)
  await assert.rejects(twitch.begin())
})
