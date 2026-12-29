// Plays the part of OpenAI's sign-in and answers, so tests need no account and spend nothing.
const crypto = require('node:crypto')
const http = require('node:http')
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

// Text comes a word at a time before the finished item.
const words = (item) => item.content?.[0].text.match(/\S+\s*/g) ?? []

module.exports = async function standIn() {
  const seen = { authorize: [], token: [], revoke: [], responses: [] }
  const control = {
    seen,
    scope: 'openid resource.invoke chatgpt.tokens.use.direct',
    claims: {},
    forge: false,
    tokenError: null,
    replies: [],
    wait: 0,
    pace: 0,
    models: [{ slug: 'gpt-6.2-sol', visibility: 'list' }],
  }
  let nonce,
    challenge,
    count = 0
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const data of req) body += data
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    const at = req.url.split('?')[0]
    if (at === '/.well-known/jwks.json')
      return send(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] })
    if (at === '/api/accounts/oauth/revoke') {
      seen.revoke.push(Object.fromEntries(new URLSearchParams(body)))
      return res.end()
    }
    if (at === '/api/accounts/oauth/token') {
      const fields = Object.fromEntries(new URLSearchParams(body))
      seen.token.push(fields)
      if (control.tokenError) return send(400, { error: control.tokenError })
      if (fields.grant_type === 'authorization_code') {
        const proof = crypto.createHash('sha256').update(fields.code_verifier).digest('base64url')
        if (proof !== challenge) return send(400, { error: 'invalid_grant' })
      }
      const claims = {
        iss: control.url,
        aud: 'oaiapp_test',
        sub: 'person-1',
        exp: Date.now() / 1000 + 600,
        nonce,
        ...control.claims,
      }
      const text = part({ alg: 'RS256', kid: 'k1' }) + '.' + part(claims)
      const signature = crypto.sign('RSA-SHA256', Buffer.from(text), privateKey)
      if (control.forge) signature[0] ^= 1
      count++
      return send(200, {
        access_token: 'access-' + count,
        refresh_token: 'refresh-' + count,
        id_token: text + '.' + signature.toString('base64url'),
        expires_in: 3600,
        scope: control.scope,
      })
    }
    if (at === '/models') return send(200, { models: control.models })
    if (at === '/responses') {
      seen.responses.push({ headers: req.headers, body: JSON.parse(body) })
      const events = control.replies.shift()
      await new Promise((resolve) => setTimeout(resolve, control.wait))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const event of events) {
        res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
        if (control.pace) await new Promise((resolve) => setTimeout(resolve, control.pace))
      }
      return res.end()
    }
    send(404, {})
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  control.url = 'http://127.0.0.1:' + server.address().port
  // What the browser does: the person says yes, and it returns to the app.
  control.browser =
    (change = {}) =>
    async (address) => {
      const query = Object.fromEntries(new URL(address).searchParams)
      seen.authorize.push(query)
      nonce = query.nonce
      challenge = query.code_challenge
      const back = new URL(query.redirect_uri)
      const answer = { code: 'one-time', state: query.state, client_id: 'oaiapp_test', ...change }
      for (const [key, value] of Object.entries(answer))
        if (value) back.searchParams.set(key, value)
      control.trip = fetch(back)
      control.landed = await control.trip
    }
  control.close = () => {
    server.closeAllConnections()
    server.close()
  }
  // Streamed answers in the shape the Responses API uses.
  control.answer = (...items) => [
    ...items.flatMap((item) => [
      ...words(item).map((delta) => ({ type: 'response.output_text.delta', delta })),
      { type: 'response.output_item.done', item },
    ]),
    { type: 'response.completed', response: { status: 'completed', output: [] } },
  ]
  control.say = (text) => ({
    type: 'message',
    id: 'm1',
    role: 'assistant',
    status: 'completed',
    content: [{ type: 'output_text', text, annotations: [] }],
  })
  control.call = (name, input) => ({
    type: 'function_call',
    id: 'f1',
    call_id: 'c1',
    namespace: 'vopicast',
    name,
    arguments: JSON.stringify(input),
    status: 'completed',
  })
  return control
}
