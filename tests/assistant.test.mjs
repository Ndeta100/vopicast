import test from 'node:test'
import assert from 'node:assert/strict'
import web from 'node:http'
import { describe, perform, settings } from '../app/studio/actions.mjs'
import { defaults } from '../app/studio/options.mjs'
import { createConversation } from '../build/assistant.cjs'
import { tools } from '../desktop/assistant/tools.cjs'

function studio(extra = {}) {
  const calls = []
  const log =
    (name, result) =>
    (...args) => {
      calls.push([name, ...args])
      return result
    }
  return {
    calls,
    options: { ...defaults },
    active: {},
    muted: {},
    scene: 'intro',
    live: '',
    recording: '',
    chat: 'off',
    logo: null,
    canStart: true,
    desktop: {},
    available: () => true,
    confirm: log('confirm', false),
    update: log('update'),
    selectScene: log('selectScene'),
    toggle: log('toggle', true),
    setMuted: log('setMuted'),
    start: log('start'),
    stop: log('stop'),
    openGoLive: log('openGoLive'),
    openPanel: log('openPanel', true),
    ...extra,
  }
}
const names = (s) => s.calls.map(([name]) => name)

test('Every setting and action offered to the assistant exists', async () => {
  const offered = tools.find((tool) => tool.name === 'change_setting').schema.properties.setting
    .enum
  assert.deepEqual([...offered].sort(), Object.keys(settings).sort())
  for (const { name, schema } of tools) {
    const inputs = Object.entries(schema.properties).map(([key, { type, enum: list }]) => [
      key,
      list?.[0] ?? { boolean: true, integer: 50, string: 'x' }[type],
    ])
    const result = await perform(name, Object.fromEntries(inputs), studio())
    assert.notEqual(result.note, 'Unknown action.', name)
  }
})

test('A stream only starts after a yes, and never behind the Go live window', async () => {
  const start = (s) => perform('control_output', { action: 'start_stream' }, s)
  const ways = {
    goLiveOpen: () => false,
    goLiveOn: () => ['youtube', 'tiktok'],
    startStream: async () => ({ ok: true, note: 'The stream is starting.' }),
  }
  const never = async () => assert.fail('must not start')
  const refused = studio({ ...ways, startStream: never })
  assert.equal((await start(refused)).ok, false)
  assert.match(
    refused.calls[0][1],
    /on YouTube and TikTok now\? .*Starting soon.*microphone is off/,
  )
  const open = studio({ ...ways, options: { ...defaults, streamFor: 'public' } })
  await start(open)
  assert.match(open.calls[0][1], /Everyone can watch/)
  // The switch for acting without asking does not cover going live.
  const free = studio({ ...ways, startStream: never, options: { ...defaults, freeHands: true } })
  assert.equal((await start(free)).ok, false)
  assert.deepEqual(names(free), ['confirm'])
  assert.equal((await start(studio({ ...ways, goLiveOpen: () => true }))).ok, false)
  assert.equal((await start(studio({ ...ways, confirm: async () => true }))).ok, true)
})

test('Acting without asking covers only what is easy to undo', async () => {
  const options = { ...defaults, freeHands: true, camBackground: 'blur' }
  const live = () => studio({ live: 'Sending', active: { mic: true }, options })
  for (const [name, input] of [
    ['set_source', { source: 'camera', on: true }],
    ['set_mute', { channel: 'microphone', muted: false }],
    ['control_output', { action: 'end_stream' }],
    ['change_setting', { setting: 'camera_background', value: 'as_it_is' }],
    ['change_setting', { setting: 'hide_vopicast_from_viewers', value: 'off' }],
    ['change_setting', { setting: 'sound_viewers_hear', value: 'everything' }],
  ]) {
    const s = live()
    assert.equal((await perform(name, input, s)).ok, false, JSON.stringify(input))
    assert.deepEqual(names(s), ['confirm'])
  }
  const youtube = { ready: true, link: 'x', save: async () => ({ ok: true }) }
  const details = { title: 'New', description: '', who_can_watch: 'keep' }
  const s = { ...live(), youtube }
  assert.equal((await perform('set_stream_details', details, s)).ok, true)
  assert.deepEqual(names(s), [])
  const asks = { ...live(), youtube, options: defaults }
  assert.equal((await perform('set_stream_details', details, asks)).ok, false)
})

test('Links are kept whole or not at all', async () => {
  const s = studio()
  const change = (value) => perform('change_setting', { setting: 'my_links', value }, s)
  assert.equal((await change('https://example.com/' + 'x'.repeat(40))).ok, false)
  assert.equal((await change('youtube.com/@me, x.com/me')).ok, true)
  assert.deepEqual(s.calls, [['update', { links: ['youtube.com/@me', 'x.com/me'] }]])
})

test('A live thumbnail of the person or their screen always needs a yes', async () => {
  const make = async (background) => {
    const s = studio({
      live: 'Sending',
      options: { ...defaults, freeHands: true },
      youtube: {
        ...{ ready: true, link: 'x', makeThumbnail: async () => 'data' },
        save: async () => ({ ok: true }),
      },
    })
    const wish = { text: 'HI', colors: 'Tide', picture_name: '', place: 'beside_words' }
    return (await perform('make_thumbnail', { ...wish, background }, s)).ok
  }
  assert.equal(await make('camera'), false)
  assert.equal(await make('screen'), false)
  assert.equal(await make('artwork'), true)
})

test('The assistant uses pictures by name, on cards and thumbnails', async () => {
  const made = []
  const s = studio({
    options: { ...defaults, pictures: [{ id: 'p1', name: 'Dunk' }] },
    youtube: {
      ready: true,
      shows: { stream: false, camera: true, screen: false },
      makeThumbnail: async (wish) => (made.push(wish), 'data'),
      save: async () => ({ ok: true }),
    },
  })
  const change = (value) => perform('change_setting', { setting: 'opening_picture', value }, s)
  assert.equal((await change('nothing like it')).ok, false)
  assert.equal((await change('dunk')).ok, true)
  assert.deepEqual(s.calls, [['update', { titlePicture: 'p1' }]])
  const make = (background, picture_name = '', place = 'beside_words') =>
    perform(
      'make_thumbnail',
      { ...{ text: 'GAME NIGHT', colors: 'Tide', background }, picture_name, place },
      s,
    )
  assert.equal((await make('my_picture', 'Dunk')).ok, true)
  assert.equal((await make('camera', '', 'behind_words')).ok, true)
  assert.equal((await make('my_picture', 'Other')).ok, false)
  assert.match((await make('stream_picture')).note, /title card/)
  assert.match((await make('screen')).note, /off/)
  assert.deepEqual(
    made.map(({ from, beside }) => [from, beside]),
    [
      ['p1', true],
      ['camera', false],
    ],
  )
})

test('Opening the Go live window leaves the start to the person', async () => {
  const s = studio()
  const result = await perform('control_output', { action: 'open_go_live' }, s)
  assert.deepEqual(names(s), ['openGoLive'])
  assert.match(result.note, /has to press Start stream/)
})

test('While live, being seen or heard and ending the stream need a yes', async () => {
  const risky = [
    ['set_source', { source: 'camera', on: true }],
    ['set_mute', { channel: 'microphone', muted: false }],
    ['control_output', { action: 'end_stream' }],
  ]
  for (const [name, input] of risky) {
    const refused = studio({ live: 'Sending', active: { mic: true } })
    assert.equal((await perform(name, input, refused)).ok, false)
    assert.deepEqual(names(refused), ['confirm'])
    const allowed = studio({ live: 'Sending', active: { mic: true }, confirm: async () => true })
    assert.equal((await perform(name, input, allowed)).ok, true)
    assert.equal(allowed.calls.length, 1)
  }
})

test('Bad values are refused with the accepted ones and numbers stay in range', async () => {
  const s = studio()
  const change = (setting, value) => perform('change_setting', { setting, value }, s)
  assert.match((await change('camera_shape', 'triangle')).note, /Circle, Square, Wide/)
  assert.equal((await change('constructor', 'on')).ok, false)
  assert.equal((await change('play_music', 'on')).ok, false)
  assert.equal(s.calls.length, 0)
  await change('camera_size', '9999')
  await change('camera_position', 'top right')
  await perform('set_volume', { channel: 'music', level: 900 }, s)
  assert.deepEqual(s.calls, [
    ['update', { size: 480 }],
    ['update', { x: 1, y: 0 }],
    ['update', { music: 100 }],
  ])
  const live = studio({ live: 'Sending' })
  assert.equal(
    (await perform('change_setting', { setting: 'quality', value: '1080p60' }, live)).ok,
    false,
  )
})

test('The studio state sent out has no device, window or channel details', () => {
  const s = studio({
    options: { ...defaults, cameraId: 'cam-77', micId: 'mic-77', channel: 'me77' },
  })
  assert.doesNotMatch(JSON.stringify(describe(s)), /77/)
})

// A stand-in for each company, so the tests never need a key or spend money.
async function serve(replies, run) {
  const seen = []
  const server = web.createServer((req, res) => {
    let body = ''
    req.on('data', (data) => (body += data))
    req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: body && JSON.parse(body) })
      const { http: status = 200, ...data } = replies.shift()
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(data))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    await run('http://127.0.0.1:' + server.address().port, seen)
  } finally {
    server.closeAllConnections()
    server.close()
  }
}
const claude = (stop_reason, ...content) => ({
  type: 'message',
  role: 'assistant',
  stop_reason,
  content,
})
const openai = (...output) => ({ object: 'response', status: 'completed', output })
const scene = { scene: 'break' }

test('Claude can use a tool, sees its result and remembers the conversation', () =>
  serve(
    [
      claude(
        'tool_use',
        { type: 'thinking', thinking: '', signature: 'sig' },
        { type: 'tool_use', id: 't1', name: 'change_scene', input: scene },
      ),
      claude('end_turn', { type: 'text', text: 'You are on a break.' }),
      claude('end_turn', { type: 'text', text: 'Welcome back.' }),
    ],
    async (baseURL, seen) => {
      const talk = createConversation('claude', 'sk-ant-test', { baseURL })
      const ran = []
      const run = async (...args) => (ran.push(args), { ok: true, note: 'Now showing.' })
      assert.equal(await talk.ask('take a break', run), 'You are on a break.')
      assert.deepEqual(ran, [['change_scene', scene]])
      const [first, second] = seen
      assert.equal(first.headers.authorization, 'Bearer sk-ant-test')
      assert.equal(first.body.model, 'claude-opus-5-6')
      assert(
        first.body.tools.every((tool) => tool.strict && !tool.input_schema.additionalProperties),
      )
      assert.equal(second.body.messages[1].content[0].signature, 'sig')
      assert.equal(second.body.messages[2].content[0].tool_use_id, 't1')
      await talk.ask('I am back', run)
      assert.deepEqual(seen[2].body.messages.slice(0, 3), second.body.messages)
    },
  ))

test('Steps left unfinished by a model that was replaced are not sent back or run', () =>
  serve(
    [
      claude(
        'tool_use',
        { type: 'thinking', thinking: '', signature: 'old' },
        { type: 'tool_use', id: 'old', name: 'control_output', input: { action: 'end_stream' } },
        { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } },
        { type: 'tool_use', id: 'new', name: 'change_scene', input: scene },
      ),
      claude('end_turn', { type: 'text', text: 'Done.' }),
    ],
    async (baseURL, seen) => {
      const ran = []
      const talk = createConversation('claude', 'k', { baseURL })
      await talk.ask('break', async (name) => (ran.push(name), { ok: true, note: 'ok' }))
      assert.deepEqual(ran, ['change_scene'])
      const types = seen[1].body.messages[1].content.map((block) => block.type)
      assert.deepEqual(types, ['fallback', 'tool_use'])
    },
  ))

test('An unfinished Claude answer runs nothing', () =>
  serve(
    [claude('max_tokens', { type: 'tool_use', id: 't', name: 'change_scene', input: scene })],
    async (baseURL) => {
      const talk = createConversation('claude', 'k', { baseURL })
      assert.match(await talk.ask('x', () => assert.fail('must not run')), /could not finish/)
    },
  ))

test('OpenAI can use the same tools and stores nothing', () =>
  serve(
    [
      openai(
        { type: 'reasoning', id: 'r1', summary: [], encrypted_content: 'enc' },
        {
          type: 'function_call',
          id: 'f1',
          call_id: 'c1',
          name: 'change_scene',
          arguments: JSON.stringify(scene),
          status: 'completed',
        },
      ),
      openai({
        type: 'message',
        id: 'm1',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'You are on a break.', annotations: [] }],
      }),
    ],
    async (baseURL, seen) => {
      const talk = createConversation('openai', 'sk-test', { baseURL })
      const ran = []
      const run = async (...args) => (ran.push(args), { ok: true, note: 'Now showing.' })
      assert.equal(await talk.ask('take a break', run), 'You are on a break.')
      assert.deepEqual(ran, [['change_scene', scene]])
      const [first, second] = seen
      assert.equal(first.headers.authorization, 'Bearer sk-test')
      assert.equal(first.body.store, false)
      assert(first.body.tools.every((tool) => tool.strict && tool.type === 'function'))
      const kinds = second.body.input.map((item) => item.type || item.role)
      assert.deepEqual(kinds, ['user', 'reasoning', 'function_call', 'function_call_output'])
      assert.equal(second.body.input[3].output, 'Now showing.')
    },
  ))

test('Failures say what to do and never repeat the key', async () => {
  for (const id of ['claude', 'openai']) {
    const secret = 'sk-very-secret'
    await serve(
      [{ http: 401, error: { type: 'authentication_error', message: 'bad ' + secret } }],
      async (baseURL) => {
        const talk = createConversation(id, secret, { baseURL })
        const error = await talk.check().catch((e) => e)
        assert.match(talk.explain(error), /did not accept this key/)
        assert(!talk.explain(error).includes(secret))
      },
    )
    const offline = createConversation(id, 'k', { baseURL: 'http://127.0.0.1:9', maxRetries: 0 })
    assert.match(offline.explain(await offline.check().catch((e) => e)), /internet connection/)
  }
})
