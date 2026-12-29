const crypto = require('node:crypto')
const { askBrowser, SignInError, random, challenge } = require('../accounts/browser.cjs')

// Continue with ChatGPT: the person signs in with their browser and their own plan pays for answers.
// Follows https://developers.openai.com/siwc/token-sharing-open-source/sign-in
const AUTH = 'https://auth.openai.com'
const API = 'https://api.openai.com/v1'
const PLAN = 'chatgpt.tokens.use.direct'
const SCOPES = 'openid profile email offline_access resource.invoke ' + PLAN
const NEW_CLIENT = 'dynamic_agent_client'

const form = (fields) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(fields),
  redirect: 'error',
  signal: AbortSignal.timeout(20000),
})

async function tokens(auth, fields) {
  let reply
  try {
    reply = await fetch(auth + '/api/accounts/oauth/token', form({ ...fields, resource: API }))
  } catch {
    throw new SignInError('offline')
  }
  const data = await reply.json().catch(() => ({}))
  if (reply.ok && data.access_token) return data
  // Only a clear refusal means signing in again. Anything else may be a passing fault.
  const code = data.error?.code || data.error
  const over = /^(invalid_grant|invalid_refresh_token|token_expired|refresh_token_\w+)$/.test(code)
  throw new SignInError(over ? 'expired' : 'unavailable')
}

async function verify(auth, token, clientId, nonce) {
  const [head, body, signature] = String(token).split('.')
  const parse = (part) => JSON.parse(Buffer.from(part, 'base64url'))
  let claims
  try {
    const { alg, kid } = parse(head)
    const reply = await fetch(auth + '/.well-known/jwks.json', {
      signal: AbortSignal.timeout(20000),
    })
    const key = (await reply.json()).keys.find((item) => item.kid === kid && item.kty === 'RSA')
    const valid =
      alg === 'RS256' &&
      crypto.verify(
        'RSA-SHA256',
        Buffer.from(head + '.' + body),
        crypto.createPublicKey({ key, format: 'jwk' }),
        Buffer.from(signature, 'base64url'),
      )
    if (valid) claims = parse(body)
  } catch {}
  const audience = [claims?.aud].flat()
  if (
    !claims?.sub ||
    claims.iss !== auth ||
    !audience.includes(clientId) ||
    (audience.length > 1 && claims.azp !== clientId) ||
    !(claims.exp * 1000 > Date.now() - 60000) ||
    claims.nonce !== nonce
  )
    throw new SignInError('invalid')
  return claims
}

const kept = (data) => ({
  access: data.access_token,
  refresh: data.refresh_token,
  expires: Date.now() + (data.expires_in || 3600) * 1000,
})

// Waits on this PC for the browser to come back, then trades the one-time code for tokens.
async function signIn({ open, saved = {}, signal, auth = AUTH }) {
  const host = saved.host || 'urn:uuid:' + crypto.randomUUID()
  const nonce = random(),
    verifier = random()
  return askBrowser({
    path: '/auth/callback',
    explain: explainSignIn,
    complete,
    open,
    signal,
    address: (redirect, state) =>
      auth +
      '/api/accounts/authorize?' +
      new URLSearchParams({
        client_id: saved.client || NEW_CLIENT,
        ...(saved.client ? {} : { agent_name_hint: 'Vopicast' }),
        ext_agent_host_id: host,
        response_type: 'code',
        redirect_uri: redirect,
        scope: SCOPES,
        resource: API,
        state,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: challenge(verifier),
      }),
  })
  async function complete(result, redirect) {
    const issued = result.get('client_id')
    const client = saved.client || issued
    if (!client || client === NEW_CLIENT || (issued && issued !== client) || !result.get('code'))
      throw new SignInError('invalid')
    const data = await tokens(auth, {
      grant_type: 'authorization_code',
      client_id: client,
      code: result.get('code'),
      code_verifier: verifier,
      redirect_uri: redirect,
    })
    const { sub } = await verify(auth, data.id_token, client, nonce)
    if (saved.subject && saved.subject !== sub) throw new SignInError('invalid')
    if (!String(data.scope).split(' ').includes(PLAN) || !data.refresh_token)
      throw new SignInError('declined')
    return { host, client, subject: sub, ...kept(data) }
  }
}

// Hands out a working token. Each refresh replaces the last one, so only one runs at a time.
function createSession(account, { save, auth = AUTH }) {
  let current = account,
    renewing = null
  async function renew() {
    const data = await tokens(auth, {
      grant_type: 'refresh_token',
      client_id: current.client,
      refresh_token: current.refresh,
    })
    current = { ...current, ...kept({ refresh_token: current.refresh, ...data }) }
    await save(current)
    return current.access
  }
  return {
    token() {
      if (current.expires - Date.now() > 120000) return Promise.resolve(current.access)
      renewing ??= renew().finally(() => (renewing = null))
      return renewing
    },
    async end() {
      const fields = {
        token: current.refresh,
        token_type_hint: 'refresh_token',
        client_id: current.client,
      }
      const reply = await fetch(auth + '/api/accounts/oauth/revoke', form(fields)).catch(() => null)
      return !!reply?.ok
    },
  }
}

const reasons = {
  offline: 'Could not reach ChatGPT. Check your internet connection.',
  declined: 'ChatGPT did not allow Vopicast to use your plan. Try again and choose Allow.',
  timeout: 'Sign-in took too long. Try again.',
  stopped: 'Sign-in was cancelled.',
  expired: 'Your ChatGPT sign-in has ended. Press Disconnect, then sign in again.',
  invalid: 'ChatGPT sent back an answer Vopicast could not confirm. Try again.',
  unavailable: 'ChatGPT sign-in is not working right now. Try again in a few minutes.',
}
const explainSignIn = (error) => reasons[error?.reason] || reasons.unavailable

module.exports = { signIn, createSession, SignInError, explainSignIn }
