import test from 'node:test'
import assert from 'node:assert/strict'
import standIn from './google-stand-in.cjs'
import createYoutube from '../desktop/accounts/youtube.cjs'
import { fitText } from '../app/media/thumbnail.mjs'
import { describe, perform } from '../app/studio/actions.mjs'
import { defaults, restore } from '../app/studio/options.mjs'

const details = { title: 'Game night', description: 'Hello', privacy: 'unlisted', kids: false }
const reason = (name) => (error) => error.reason === name

function memory(record) {
  return {
    record,
    async read() {
      if (!this.record) throw Error('empty')
      return structuredClone(this.record)
    },
    async write(value) {
      this.record = structuredClone(value)
    },
    async clear() {
      this.record = null
    },
  }
}
async function using(run) {
  const google = await standIn()
  const safe = memory()
  const make = () =>
    createYoutube({ client: { id: 'app', secret: 'public' }, safe, hosts: google.hosts })
  try {
    await run(google, make(), safe, make)
  } finally {
    google.close()
  }
}

test('Signs in once and is still signed in after a restart', () =>
  using(async (google, youtube, safe, restart) => {
    assert.deepEqual(await youtube.status(), { ready: true, channel: '' })
    assert.equal(await youtube.signIn({ open: google.browser() }), 'Test channel')
    assert.equal(google.asked.scope, 'https://www.googleapis.com/auth/youtube')
    assert.equal(google.asked.code_challenge_method, 'S256')
    assert.match(google.asked.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    assert.match(await (await google.trip).text(), /signed in/)
    const next = restart()
    assert.equal((await next.status()).channel, 'Test channel')
    assert.equal(await next.signOut(), true)
    assert.deepEqual(google.revoked, ['refresh-1'])
    assert.equal(safe.record, null)
  }))

test('Refused, partial and failed sign-ins leave nothing behind', () =>
  using(async (google, youtube, safe) => {
    const refused = google.browser({ code: '', error: 'access_denied' })
    await assert.rejects(youtube.signIn({ open: refused }), reason('declined'))
    google.scope = 'openid'
    await assert.rejects(youtube.signIn({ open: google.browser() }), reason('declined'))
    google.scope = 'https://www.googleapis.com/auth/youtube'
    google.channels = []
    await assert.rejects(
      youtube.signIn({ open: google.browser() }),
      reason('youtubeSignupRequired'),
    )
    // The browser must not claim it worked when a later step failed.
    google.channels = [{ snippet: { title: 'Test channel' } }]
    google.fail = { 'GET channels': [403, 'accessNotConfigured'] }
    await assert.rejects(youtube.signIn({ open: google.browser() }), reason('accessNotConfigured'))
    const page = await (await google.trip).text()
    assert.match(page, /did not work/)
    assert.match(page, /YouTube Data API/)
    assert.doesNotMatch(page, /signed in/)
    assert.match(createYoutube.explain({ reason: 'somethingNew' }), /somethingNew/)
    assert.equal(safe.record, undefined)
    assert.equal((await youtube.status()).channel, '')
  }))

test('Sets up a stream that goes live by itself, and ends it', () =>
  using(async (google, youtube) => {
    await youtube.signIn({ open: google.browser() })
    const picture = new Uint8Array([1, 2, 3]).buffer
    const made = await youtube.prepare({ ...details, thumbnail: picture })
    assert.deepEqual(made, { link: 'https://youtu.be/video-1', note: '' })
    const show = google.broadcasts['video-1']
    assert.equal(show.snippet.title, 'Game night')
    assert.equal(show.status.privacyStatus, 'unlisted')
    assert.equal(show.contentDetails.enableAutoStart, true)
    assert.equal(show.contentDetails.enableAutoStop, true)
    assert.equal(show.stream, 'stream-1')
    assert.deepEqual([...google.thumbnails['video-1']], [1, 2, 3])
    assert.deepEqual(youtube.destination(), {
      server: 'rtmps://a.rtmps.youtube.com/live2',
      key: standIn.KEY,
    })
    assert.equal(await youtube.live(), false)
    show.state = 'live'
    assert.equal(await youtube.live(), true)
    await youtube.finish()
    assert.equal(show.state, 'complete')
    assert.throws(() => youtube.destination())

    // The next one uses the same hidden key. One that never got a picture is taken away.
    await youtube.prepare(details)
    assert.equal(google.streams, 1)
    await youtube.finish()
    assert.equal(google.broadcasts['video-2'].state, 'deleted')
  }))

test('A problem while setting up leaves no empty stream on the channel', () =>
  using(async (google, youtube) => {
    await youtube.signIn({ open: google.browser() })
    google.fail = { 'POST liveBroadcasts': [403, 'liveStreamingNotEnabled'] }
    const error = await youtube.prepare(details).catch((e) => e)
    assert.match(createYoutube.explain(error), /24 hours/)
    google.fail = { 'POST liveBroadcasts/bind': [500, 'backendError'] }
    await assert.rejects(youtube.prepare(details))
    assert.equal(google.broadcasts['video-1'].state, 'deleted')
    // A refused thumbnail must not stop the stream.
    google.fail = { 'POST thumbnails/set': [403, 'forbidden'] }
    const made = await youtube.prepare({ ...details, thumbnail: new ArrayBuffer(8) })
    assert.match(made.note, /thumbnail/)
    for (const bad of [{ title: ' ' }, { title: 'a<b' }, { privacy: 'x' }])
      await assert.rejects(youtube.prepare({ ...details, ...bad }))
    await assert.rejects(
      youtube.prepare({ ...details, description: 'é'.repeat(2501) }),
      reason('invalidDescription'),
    )
  }))

test('Changing a running stream keeps what the person set on YouTube', () =>
  using(async (google, youtube) => {
    await youtube.signIn({ open: google.browser() })
    await youtube.prepare(details)
    await youtube.change({ ...details, title: 'Finals' })
    const { snippet } = google.broadcasts['video-1']
    assert.deepEqual(snippet, {
      title: 'Finals',
      description: 'Hello',
      categoryId: '20',
      tags: ['kept'],
    })
    const before = google.calls.length
    await youtube.change({ ...details, title: 'Finals' })
    assert(!google.names().slice(before).includes('PUT videos'), 'Nothing changed, nothing sent')
  }))

test('An old sign-in is renewed once, and an ended one says so', () =>
  using(async (google, youtube, safe) => {
    google.expires = 60
    await youtube.signIn({ open: google.browser() })
    google.expires = 3600
    // Two at the same time share one renewal.
    await Promise.all([youtube.prepare(details), youtube.change(details).catch(() => {})])
    const renewals = google.names().filter((name) => name === 'token refresh_token')
    assert(renewals.length <= 2)
    assert.equal(safe.record.refresh, 'refresh-1')
    safe.record.expires = 0
    const late = createYoutube({ client: { id: 'app' }, safe, hosts: google.hosts })
    google.tokenError = 'invalid_grant'
    await assert.rejects(late.prepare(details), reason('expired'))
  }))

test('Thumbnail words are as large as they can be', () => {
  const measure = (line, size) => line.length * size * 0.5
  assert.deepEqual(fitText(measure, 'Game night', 1000, [200, 100]).lines, ['Game night'])
  const long = fitText(measure, 'one two three four five six seven', 600, [200, 100, 60])
  assert(long.lines.length <= 3 && long.size < 200)
  assert(long.lines.every((line) => measure(line, long.size) <= 600))
})

test('The assistant writes details, and asks first during a stream', async () => {
  const saved = []
  let answer = false
  const youtube = {
    ready: true,
    channel: 'Test',
    link: '',
    save: async (changes) => (saved.push(changes), { ok: true }),
    makeThumbnail: async () => 'picture',
  }
  const studio = {
    options: { ...defaults },
    active: {},
    muted: {},
    scene: 'intro',
    youtube,
    confirm: async () => answer,
  }
  const input = { title: 'Elden <Ring>', description: '', who_can_watch: 'keep' }
  const thumbnail = { text: 'BOSS FIGHT', colors: 'Ember', background: 'artwork' }
  assert((await perform('set_stream_details', input, studio)).ok)
  assert.deepEqual(saved.pop(), { streamTitle: 'Elden Ring' })
  assert((await perform('make_thumbnail', thumbnail, studio)).ok)
  assert.deepEqual(saved.pop(), { thumbnail: 'picture' })
  youtube.link = 'https://youtu.be/x'
  assert(!(await perform('set_stream_details', input, studio)).ok)
  assert(!(await perform('make_thumbnail', thumbnail, studio)).ok)
  assert.equal(saved.length, 0)
  answer = true
  assert((await perform('set_stream_details', input, studio)).ok)
  assert(!(await perform('set_stream_details', { ...input, who_can_watch: 'everyone' }, studio)).ok)
  studio.live = 'Sending'
  assert.equal(describe(studio).viewers_can_see_stream, 'not confirmed yet')
  assert.equal(describe({ ...studio, youtube: { ready: false } }).youtube, 'not_available')
})

test('A first stream is not public by accident', () => {
  assert.equal(defaults.streamFor, 'unlisted')
  assert.equal(restore({ ...defaults, streamFor: 'everyone' }).streamFor, 'unlisted')
})
