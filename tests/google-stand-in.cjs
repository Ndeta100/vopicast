// Plays the part of Google's sign-in and YouTube, so tests need no account and touch no channel.
const crypto = require('node:crypto')
const http = require('node:http')
const SCOPE = 'https://www.googleapis.com/auth/youtube'
const KEY = 'hidden-key-from-youtube'

module.exports = async function standIn() {
  const control = {
    calls: [],
    scope: SCOPE,
    tokenError: '',
    fail: {}, // 'POST liveBroadcasts': [status, reason]
    broadcasts: {},
    thumbnails: {},
    revoked: [],
    channels: [{ snippet: { title: 'Test channel' } }],
    streams: 0,
    expires: 3600,
  }
  let challenge,
    count = 0
  const server = http.createServer(async (req, res) => {
    const parts = []
    for await (const data of req) parts.push(data)
    const body = Buffer.concat(parts)
    const url = new URL(req.url, 'http://x')
    const query = Object.fromEntries(url.searchParams)
    const send = (status, data = {}) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    const refuse = (status, reason) => send(status, { error: { errors: [{ reason }] } })
    if (url.pathname === '/token') {
      const fields = Object.fromEntries(new URLSearchParams(body.toString()))
      control.calls.push({ name: 'token ' + fields.grant_type, fields })
      if (control.tokenError) return send(400, { error: control.tokenError })
      if (fields.grant_type === 'authorization_code') {
        const proof = crypto.createHash('sha256').update(fields.code_verifier).digest('base64url')
        if (proof !== challenge) return send(400, { error: 'invalid_grant' })
      }
      count++
      const lasting = fields.grant_type === 'authorization_code'
      return send(200, {
        access_token: 'access-' + count,
        ...(lasting ? { refresh_token: 'refresh-' + count } : {}),
        expires_in: control.expires,
        scope: control.scope,
      })
    }
    if (url.pathname === '/revoke') {
      control.revoked.push(new URLSearchParams(body.toString()).get('token'))
      return send(200)
    }
    const name = req.method + ' ' + url.pathname.replace(/^(\/upload)?\/youtube\/v3\//, '')
    const json = /json/.test(req.headers['content-type']) ? JSON.parse(body) : null
    control.calls.push({ name, query, body: json })
    if (req.headers.authorization !== 'Bearer access-' + count) return refuse(401, 'authError')
    if (control.fail[name]) return refuse(...control.fail[name])
    const show = control.broadcasts[query.id]
    switch (name) {
      case 'GET channels':
        return send(200, { items: control.channels })
      case 'POST liveStreams':
      case 'GET liveStreams': {
        const id = query.id || 'stream-' + ++control.streams
        const stream = {
          id,
          cdn: {
            ingestionInfo: {
              streamName: KEY,
              ingestionAddress: 'rtmp://a.rtmp.youtube.com/live2',
              rtmpsIngestionAddress: 'rtmps://a.rtmps.youtube.com/live2',
            },
          },
        }
        return send(200, name.startsWith('GET') ? { items: [stream] } : stream)
      }
      case 'POST liveBroadcasts': {
        const id = 'video-' + (Object.keys(control.broadcasts).length + 1)
        control.broadcasts[id] = { ...json, id, state: 'ready' }
        return send(200, { id })
      }
      case 'POST liveBroadcasts/bind':
        show.stream = query.streamId
        return send(200, { id: query.id })
      case 'GET liveBroadcasts':
        return send(200, { items: show ? [{ status: { lifeCycleStatus: show.state } }] : [] })
      case 'POST liveBroadcasts/transition':
        show.state = query.broadcastStatus
        return send(200, { id: query.id })
      case 'DELETE liveBroadcasts':
        show.state = 'deleted'
        return send(204)
      case 'GET videos':
        return send(200, {
          items: [{ snippet: { categoryId: '20', tags: ['kept'], ...show.snippet } }],
        })
      case 'PUT videos': {
        if (!json.snippet.title || !json.snippet.categoryId)
          return refuse(400, 'invalidVideoMetadata')
        control.broadcasts[json.id].snippet = json.snippet
        return send(200)
      }
      case 'POST thumbnails/set':
        control.thumbnails[query.videoId] = body
        return send(200)
    }
    refuse(404, 'notFound')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  control.hosts = {
    auth: base + '/auth',
    token: base + '/token',
    revoke: base + '/revoke',
    api: base,
  }
  // What the browser does: the person says yes, and it returns to the app.
  control.browser =
    (change = {}) =>
    async (address) => {
      const query = Object.fromEntries(new URL(address).searchParams)
      control.asked = query
      challenge = query.code_challenge
      const back = new URL(query.redirect_uri)
      for (const [key, value] of Object.entries({ code: 'once', state: query.state, ...change }))
        if (value) back.searchParams.set(key, value)
      control.trip = fetch(back)
      control.landed = await control.trip
    }
  control.names = () => control.calls.map(({ name }) => name)
  control.close = () => {
    server.closeAllConnections()
    server.close()
  }
  return control
}
module.exports.KEY = KEY
