const OAUTH = 'https://id.twitch.tv/oauth2/'
const SCOPE = 'channel:read:stream_key'
const SERVER = 'rtmps://ingest.global-contribute.live-video.net:443/app'

function createTwitch(request = fetch) {
  let pending = null,
    account = null
  async function post(endpoint, params) {
    const res = await request(OAUTH + endpoint, {
      method: 'POST',
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(10000),
    })
    const data = await res.json()
    if (!res.ok && data.message !== 'authorization_pending')
      throw Error('Authorization declined or expired')
    return data
  }
  return {
    async begin(clientId) {
      if (!/^[a-zA-Z0-9]{10,64}$/.test(clientId)) throw Error('Check the Twitch public client ID')
      const base = { client_id: clientId, scopes: SCOPE }
      const data = await post('device', base)
      const address = new URL(data.verification_uri)
      if (address.origin !== 'https://www.twitch.tv' || address.pathname !== '/activate')
        throw Error('Invalid Twitch address')
      pending = { base, code: data.device_code, expires: Date.now() + data.expires_in * 1000 }
      return { code: data.user_code, url: address.href, interval: Math.max(data.interval || 5, 5) }
    },
    async poll() {
      const flow = pending
      if (!flow || flow.expires < Date.now()) throw Error('Code expired')
      const token = await post('token', {
        ...flow.base,
        device_code: flow.code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      })
      if (!token.access_token) return ''
      const headers = {
        Authorization: 'Bearer ' + token.access_token,
        'Client-Id': flow.base.client_id,
      }
      async function get(endpoint) {
        const res = await request('https://api.twitch.tv/helix/' + endpoint, {
          headers,
          signal: AbortSignal.timeout(10000),
        })
        if (!res.ok) throw Error('Twitch channel unavailable')
        return (await res.json()).data[0]
      }
      const user = await get('users')
      const { stream_key } = await get('streams/key?broadcaster_id=' + encodeURIComponent(user.id))
      if (flow !== pending || !stream_key) throw Error('Authorization canceled')
      account = { key: stream_key, server: SERVER }
      pending = null
      return user.login
    },
    disconnect() {
      account = null
      pending = null
    },
    destination() {
      if (!account) throw Error('Connect Twitch first')
      return { ...account }
    },
  }
}
module.exports = { createTwitch }
