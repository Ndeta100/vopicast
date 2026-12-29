import test from 'node:test'
import assert from 'node:assert/strict'
import standIn from './openai-stand-in.cjs'
import service from '../build/assistant.cjs'

const { createConversation, createSession, signIn } = service

async function using(run) {
  const openai = await standIn()
  try {
    await run(openai, (options) => signIn({ auth: openai.url, open: openai.browser(), ...options }))
  } finally {
    openai.close()
  }
}
const reason = (name) => (error) => error.reason === name

test('Signs in with a plan and keeps what is needed to stay signed in', () =>
  using(async (openai, enter) => {
    const account = await enter()
    assert.equal(account.client, 'oaiapp_test')
    assert.equal(account.subject, 'person-1')
    assert.equal(account.access, 'access-1')
    const [asked] = openai.seen.authorize
    assert.equal(asked.client_id, 'dynamic_agent_client')
    assert.equal(asked.agent_name_hint, 'Vopicast')
    assert.match(asked.ext_agent_host_id, /^urn:uuid:/)
    assert.match(asked.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)
    assert.equal(asked.code_challenge_method, 'S256')
    assert.match(await (await openai.trip).text(), /signed in/)

    // The same person coming back reuses the registration and the PC's id.
    const again = await enter({ saved: account })
    const second = openai.seen.authorize[1]
    assert.equal(second.client_id, 'oaiapp_test')
    assert.equal(second.agent_name_hint, undefined)
    assert.equal(again.host, account.host)
  }))

test('Refuses forged, mismatched or incomplete sign-ins', () =>
  using(async (openai, enter) => {
    openai.forge = true
    await assert.rejects(enter(), reason('invalid'))
    openai.forge = false
    for (const claims of [{ nonce: 'x' }, { aud: 'other' }, { iss: 'https://evil' }, { exp: 1 }]) {
      openai.claims = claims
      await assert.rejects(enter(), reason('invalid'), JSON.stringify(claims))
    }
    openai.claims = {}
    const other = { host: 'urn:uuid:1', client: 'oaiapp_test', subject: 'someone-else' }
    await assert.rejects(enter({ saved: other }), reason('invalid'))
    await assert.rejects(enter({ open: openai.browser({ client_id: '' }) }), reason('invalid'))
    openai.scope = 'openid'
    await assert.rejects(enter(), reason('declined'))
    const refused = openai.browser({ code: '', error: 'access_denied' })
    await assert.rejects(enter({ open: refused }), reason('declined'))
  }))

test('A page that does not know the secret state is ignored, and cancel works', () =>
  using(async (openai, enter) => {
    const stop = new AbortController()
    const open = async (address) => {
      await openai.browser({ state: 'guess' })(address)
      assert.equal(openai.landed.status, 404)
      stop.abort()
    }
    await assert.rejects(enter({ open, signal: stop.signal }), reason('stopped'))
    assert.equal(openai.seen.token.length, 0)
  }))

test('Renews once for many requests, saves the new token and can sign out', () =>
  using(async (openai) => {
    const saved = []
    const old = { client: 'oaiapp_test', access: 'old', refresh: 'r0', expires: 0 }
    const session = createSession(old, { auth: openai.url, save: async (a) => saved.push(a) })
    assert.deepEqual(await Promise.all([session.token(), session.token()]), [
      'access-1',
      'access-1',
    ])
    assert.equal(openai.seen.token.length, 1)
    assert.equal(openai.seen.token[0].refresh_token, 'r0')
    assert.equal(saved[0].refresh, 'refresh-1')
    assert.equal(await session.end(), true)
    assert.equal(openai.seen.revoke[0].token, 'refresh-1')

    openai.tokenError = 'invalid_grant'
    const ended = createSession(old, { auth: openai.url, save: async () => {} })
    const talk = createConversation('chatgpt', ended.token, { baseURL: openai.url })
    const error = await talk.check().catch((e) => e)
    assert.match(talk.explain(error), /sign in again/)
  }))

test('Answers on the plan route use tools, store nothing and explain limits', () =>
  using(async (openai) => {
    openai.replies = [
      openai.answer(
        { type: 'reasoning', id: 'r1', summary: [], encrypted_content: 'enc' },
        openai.call('change_scene', { scene: 'break' }),
      ),
      openai.answer(openai.say('You are on a break.')),
      [
        {
          type: 'response.failed',
          response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
        },
      ],
    ]
    const talk = createConversation('chatgpt', async () => 'plan-token', { baseURL: openai.url })
    const ran = []
    const run = async (...args) => (ran.push(args), { ok: true, note: 'Now showing.' })
    assert.equal(await talk.ask('take a break', run), 'You are on a break.')
    assert.deepEqual(ran, [['change_scene', { scene: 'break' }]])
    const [first, second] = openai.seen.responses
    assert.equal(first.headers.authorization, 'Bearer plan-token')
    assert.equal(first.body.store, false)
    assert.equal(first.body.stream, true)
    assert.equal(first.body.model, 'gpt-6.2-sol')
    assert.deepEqual(
      first.body.tools.map((tool) => tool.type),
      ['namespace'],
    )
    const kinds = second.body.input.map((item) => item.type || item.role)
    assert.deepEqual(kinds, ['user', 'reasoning', 'function_call', 'function_call_output'])
    const error = await talk.ask('again', run).catch((e) => e)
    assert.match(talk.explain(error), /usage limit/)
  }))

test('Uses a model the plan offers when the usual one is missing', () =>
  using(async (openai) => {
    openai.models = [
      { slug: 'hidden', visibility: 'hide' },
      { slug: 'small', visibility: 'list' },
    ]
    openai.replies = [openai.answer(openai.say('Hi.'))]
    const talk = createConversation('chatgpt', async () => 't', { baseURL: openai.url })
    await talk.ask('hello', async () => ({ ok: true, note: '' }))
    assert.equal(openai.seen.responses[0].body.model, 'small')
  }))
