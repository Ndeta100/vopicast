const OAUTH = 'https://id.twitch.tv/oauth2/'
const API = 'https://api.twitch.tv/helix/'
const SCOPE = 'channel:read:stream_key'
const SERVER = 'rtmps://ingest.global-contribute.live-video.net:443/app'

class TwitchError extends Error {
  constructor(reason) {
    super(reason)
    this.reason = reason
  }
}

// Continue with Twitch: the person confirms a short code in their browser. Twitch gives public apps
// like this one no secret, and each lasting sign-in can be used once to get the next one.
function createTwitch({ client, safe, request = fetch, server = SERVER }) {
  let account = null,
    loading = null,
    pending = null,
    ready = null
  const load = () =>
    (loading ??= safe
      .read()
      .then((record) => (account = record))
      .catch(() => {}))

  async function send(address, options) {
    const reply = await request(address, { ...options, signal: AbortSignal.timeout(15000) }).catch(
      () => {
        throw new TwitchError('offline')
      },
    )
    return { ok: reply.ok, status: reply.status, data: await reply.json().catch(() => ({})) }
  }
  const post = (endpoint, fields) =>
    send(OAUTH + endpoint, {
      method: 'POST',
      body: new URLSearchParams({ client_id: client.id, ...fields }),
    })
  async function keep(data) {
    account = {
      ...account,
      access: data.access_token,
      refresh: data.refresh_token,
      expires: Date.now() + (data.expires_in || 14000) * 1000,
    }
    await safe.write(account)
  }
  async function token() {
    if (!account) throw new TwitchError('expired')
    if (account.expires - Date.now() > 120000) return account.access
    const before = account
    const { ok, status, data } = await post('token', {
      grant_type: 'refresh_token',
      refresh_token: account.refresh,
    })
    if (account !== before) throw new TwitchError('expired')
    if (!ok && status < 500) {
      account = null
      await safe.clear()
      throw new TwitchError('expired')
    }
    if (!ok) throw new TwitchError('unavailable')
    await keep(data)
    return account.access
  }
  async function get(endpoint) {
    const { ok, status, data } = await send(API + endpoint, {
      headers: { authorization: 'Bearer ' + (await token()), 'client-id': client.id },
    })
    if (ok && data.data?.[0]) return data.data[0]
    // Someone removed Vopicast on Twitch or changed their password.
    if (status === 401) {
      account = null
      await safe.clear()
      throw new TwitchError('expired')
    }
    throw new TwitchError(status === 403 ? 'notReady' : 'unavailable')
  }
  return {
    async status() {
      await load()
      return { ready: !!client, channel: account?.channel || '' }
    },
    async begin() {
      if (!client) throw new TwitchError('unavailable')
      const { ok, data } = await post('device', { scopes: SCOPE })
      if (!ok) throw new TwitchError('unavailable')
      const address = new URL(data.verification_uri)
      if (address.origin !== 'https://www.twitch.tv' || address.pathname !== '/activate')
        throw new TwitchError('unavailable')
      pending = { code: data.device_code, expires: Date.now() + data.expires_in * 1000 }
      return { code: data.user_code, url: address.href, interval: Math.max(data.interval || 5, 5) }
    },
    // Returns the channel once the person has said yes, and nothing before that.
    async poll() {
      const flow = pending
      if (!flow || flow.expires < Date.now()) throw new TwitchError('timeout')
      // A short loss of connection must not end the sign-in. The code runs out by itself.
      const { ok, status, data } = await post('token', {
        scopes: SCOPE,
        device_code: flow.code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }).catch(() => ({ status: 503, data: {} }))
      if (flow !== pending) throw new TwitchError('stopped')
      const wait = status >= 500 || status === 429 || data.message === 'authorization_pending'
      if (!ok && wait) return ''
      if (!ok || !data.access_token) throw new TwitchError('declined')
      pending = null
      await keep(data)
      try {
        const user = await get('users')
        account = { ...account, id: user.id, channel: user.display_name || user.login }
        account.login = user.login
        await safe.write(account)
      } catch (error) {
        account = null
        await safe.clear()
        throw error
      }
      return account.channel
    },
    login: () => account?.login || '',
    cancel() {
      pending = null
    },
    // Asked for each stream, because people can make a new key on Twitch at any time.
    async prepare() {
      await load()
      const { id } = account || {}
      if (!id) throw new TwitchError('expired')
      const { stream_key } = await get('streams/key?broadcaster_id=' + encodeURIComponent(id))
      if (!stream_key) throw new TwitchError('unavailable')
      ready = { key: stream_key, server }
    },
    destination() {
      if (!ready || !account) throw new TwitchError('expired')
      return { ...ready }
    },
    async signOut() {
      await load()
      const { access } = account || {}
      account = pending = ready = null
      await safe.clear()
      if (access) await post('revoke', { token: access }).catch(() => {})
    },
  }
}

const reasons = {
  offline: 'Could not reach Twitch. Check your internet connection.',
  expired: 'Your Twitch sign-in has ended. Sign in again.',
  timeout: 'The code has expired. Start again.',
  stopped: 'Sign-in was cancelled.',
  declined: 'Twitch did not allow it. Start again and press Authorize.',
  notReady:
    'Twitch wants something from you first, such as two-factor sign-in. Open Twitch and check your stream settings.',
}
const explain = ({ reason }) =>
  reasons[reason] || 'Twitch is not answering as expected. Try again in a minute.'
module.exports = { createTwitch, explain }
