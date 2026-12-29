const { askBrowser, SignInError, random, challenge } = require('./browser.cjs')

// Continue with YouTube: sets up the stream on the person's channel, so nobody copies a key.
// Every call counts towards a daily limit shared by all users of the app. Keep them few.
const HOSTS = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  api: 'https://youtube.googleapis.com',
}
const SCOPE = 'https://www.googleapis.com/auth/youtube'
const PRIVACY = ['public', 'unlisted', 'private']

class YoutubeError extends Error {
  constructor(reason) {
    super(reason)
    this.reason = reason
  }
}

// YouTube refuses these characters, and counts the description in bytes.
function check({ title, description = '', privacy, kids }) {
  const name = String(title ?? '').trim()
  if (!name || name.length > 100 || /[<>]/.test(name)) throw new YoutubeError('invalidTitle')
  const about = String(description)
  if (Buffer.byteLength(about) > 5000 || /[<>]/.test(about))
    throw new YoutubeError('invalidDescription')
  if (!PRIVACY.includes(privacy)) throw new YoutubeError('invalidPrivacy')
  return { title: name, description: about, privacy, kids: !!kids }
}

module.exports = function createYoutube({ client, safe, hosts = HOSTS }) {
  let account = null,
    loading = null,
    renewing = null,
    current = null
  // One read at start. A missing or unreadable file means signed out.
  const load = () =>
    (loading ??= safe
      .read()
      .then((record) => (account = record))
      .catch(() => {}))
  const secret = client?.secret ? { client_secret: client.secret } : {}

  async function tokens(fields) {
    const reply = await fetch(hosts.token, {
      method: 'POST',
      body: new URLSearchParams({ client_id: client.id, ...secret, ...fields }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    }).catch(() => {
      throw new YoutubeError('offline')
    })
    const data = await reply.json().catch(() => ({}))
    if (reply.ok && data.access_token) return data
    throw new YoutubeError(data.error === 'invalid_grant' ? 'expired' : 'unavailable')
  }
  const kept = (data) => ({
    access: data.access_token,
    expires: Date.now() + (data.expires_in || 3600) * 1000,
    ...(data.refresh_token ? { refresh: data.refresh_token } : {}),
  })
  async function renew() {
    const before = account
    const data = await tokens({ grant_type: 'refresh_token', refresh_token: before.refresh })
    // Signed out, or signed in as someone else, while waiting.
    if (account !== before) throw new YoutubeError('expired')
    account = { ...account, ...kept(data) }
    await safe.write(account)
    return account.access
  }
  function token() {
    if (!account) throw new YoutubeError('expired')
    if (account.expires - Date.now() > 120000) return account.access
    renewing ??= renew().finally(() => (renewing = null))
    return renewing
  }
  async function call(method, path, query, body, type = 'application/json') {
    const headers = { authorization: 'Bearer ' + (await token()) }
    if (body) headers['content-type'] = type
    const reply = await fetch(hosts.api + path + '?' + new URLSearchParams(query), {
      method,
      headers,
      body: body && type === 'application/json' ? JSON.stringify(body) : body,
      redirect: 'error',
      signal: AbortSignal.timeout(type === 'application/json' ? 20000 : 60000),
    }).catch(() => {
      throw new YoutubeError('offline')
    })
    const data = await reply.json().catch(() => ({}))
    if (reply.ok) return data
    throw new YoutubeError(
      data.error?.errors?.[0]?.reason || (reply.status === 401 ? 'expired' : 'unavailable'),
    )
  }
  const api = (method, name, query, body) => call(method, '/youtube/v3/' + name, query, body)

  // Trades the one-time code for a lasting sign-in and finds the channel.
  async function enter(result, redirect, verifier, signal) {
    const data = await tokens({
      grant_type: 'authorization_code',
      code: result.get('code') || '',
      code_verifier: verifier,
      redirect_uri: redirect,
    })
    if (!String(data.scope).split(' ').includes(SCOPE) || !data.refresh_token)
      throw new SignInError('declined')
    const before = account
    account = kept(data)
    try {
      const { items } = await api('GET', 'channels', { part: 'snippet', mine: true })
      if (!items?.length) throw new YoutubeError('youtubeSignupRequired')
      if (signal?.aborted) throw new SignInError('stopped')
      account.channel = items[0].snippet.title
      await safe.write(account)
    } catch (error) {
      account = before
      throw error
    }
    return account.channel
  }

  // One hidden stream key is made the first time and used again after that.
  async function findStream() {
    if (account.streamId) {
      const { items } = await api('GET', 'liveStreams', { part: 'cdn', id: account.streamId })
      if (items?.length) return items[0]
    }
    const made = await api(
      'POST',
      'liveStreams',
      { part: 'snippet,cdn,contentDetails' },
      {
        snippet: { title: 'Vopicast' },
        cdn: { ingestionType: 'rtmp', resolution: 'variable', frameRate: 'variable' },
        contentDetails: { isReusable: true },
      },
    )
    account = { ...account, streamId: made.id }
    await safe.write(account)
    return made
  }
  const setThumbnail = (id, picture) =>
    call(
      'POST',
      '/upload/youtube/v3/thumbnails/set',
      { videoId: id },
      Buffer.from(picture),
      'image/jpeg',
    )
  const remove = (id) => api('DELETE', 'liveBroadcasts', { id }).catch(() => {})
  async function state(id) {
    const { items } = await api('GET', 'liveBroadcasts', { part: 'status', id })
    return items?.[0]?.status.lifeCycleStatus || 'complete'
  }

  return {
    async status() {
      await load()
      return { ready: !!client, channel: account?.channel || '' }
    },
    async signIn({ open, signal }) {
      await load()
      const verifier = random()
      return askBrowser({
        path: '/',
        explain,
        open,
        signal,
        address: (redirect, state) =>
          hosts.auth +
          '?' +
          new URLSearchParams({
            client_id: client.id,
            redirect_uri: redirect,
            response_type: 'code',
            scope: SCOPE,
            state,
            code_challenge: challenge(verifier),
            code_challenge_method: 'S256',
            // Lets people with several channels pick, and always returns a lasting sign-in.
            prompt: 'select_account consent',
            access_type: 'offline',
          }),
        complete: (result, redirect) => enter(result, redirect, verifier, signal),
      })
    },
    // The sign-in is removed here even if Google cannot be told.
    async signOut() {
      await load()
      const { refresh } = account || {}
      account = null
      await safe.clear()
      if (!refresh) return true
      const reply = await fetch(hosts.revoke, {
        method: 'POST',
        body: new URLSearchParams({ token: refresh }),
        signal: AbortSignal.timeout(20000),
      }).catch(() => null)
      return !!reply?.ok
    },
    // Makes the stream on YouTube. It goes live by itself when the picture arrives.
    async prepare({ thumbnail, ...rest }) {
      const details = check(rest)
      await load()
      if (current) await this.finish()
      const stream = await findStream()
      const { ingestionInfo: into } = stream.cdn
      const server = into.rtmpsIngestionAddress
      if (!/^rtmps:\/\/[\w.-]+\.youtube\.com(:\d+)?\/\w+$/.test(server))
        throw new YoutubeError('unavailable')
      const made = await api(
        'POST',
        'liveBroadcasts',
        { part: 'snippet,status,contentDetails' },
        {
          snippet: {
            title: details.title,
            description: details.description,
            scheduledStartTime: new Date().toISOString(),
          },
          status: { privacyStatus: details.privacy, selfDeclaredMadeForKids: details.kids },
          contentDetails: {
            enableAutoStart: true,
            // Ends it on YouTube even if this PC loses power.
            enableAutoStop: true,
            latencyPreference: 'low',
            monitorStream: { enableMonitorStream: false },
          },
        },
      )
      let note = ''
      try {
        await api('POST', 'liveBroadcasts/bind', { part: 'id', id: made.id, streamId: stream.id })
        if (thumbnail)
          await setThumbnail(made.id, thumbnail).catch((error) => {
            note = explain(error, 'thumbnail')
          })
      } catch (error) {
        await remove(made.id)
        throw error
      }
      current = { id: made.id, server, key: into.streamName }
      return { link: 'https://youtu.be/' + made.id, note }
    },
    destination() {
      if (!current) throw new YoutubeError('unavailable')
      return { server: current.server, key: current.key }
    },
    async live() {
      return !!current && (await state(current.id)) === 'live'
    },
    // Changes a stream that is already running.
    async change({ thumbnail, ...rest }) {
      const { title, description } = check(rest)
      const { id } = current || {}
      if (!id) throw new YoutubeError('unavailable')
      const { items } = await api('GET', 'videos', { part: 'snippet', id })
      const before = items?.[0]?.snippet
      if (!before) throw new YoutubeError('unavailable')
      if (before.title !== title || before.description !== description) {
        // YouTube empties everything that is left out, so send back what was there.
        const snippet = { title, description }
        for (const name of ['categoryId', 'tags', 'defaultLanguage', 'defaultAudioLanguage'])
          if (before[name]) snippet[name] = before[name]
        await api('PUT', 'videos', { part: 'snippet' }, { id, snippet })
      }
      if (thumbnail) await setThumbnail(id, thumbnail)
    },
    // Ends it on YouTube at once. A stream that never received a picture is taken away again.
    async finish() {
      const { id } = current || {}
      if (!id) return
      current = null
      const now = await state(id).catch(() => '')
      if (now === 'live' || now === 'liveStarting')
        await api('POST', 'liveBroadcasts/transition', {
          part: 'id',
          id,
          broadcastStatus: 'complete',
        }).catch(() => {})
      else if (now === 'ready' || now === 'created') await remove(id)
    },
  }
}

const reasons = {
  offline: 'Could not reach YouTube. Check your internet connection.',
  declined: 'YouTube did not allow it. Try again and tick the box that lets Vopicast help.',
  timeout: 'Sign-in took too long. Try again.',
  stopped: 'Sign-in was cancelled.',
  expired: 'Your YouTube sign-in has ended. Sign in again.',
  authError: 'Your YouTube sign-in has ended. Sign in again.',
  youtubeSignupRequired: 'This Google account has no YouTube channel yet. Create one on YouTube.',
  liveStreamingNotEnabled:
    'Live streaming is not switched on for your channel. Switch it on in YouTube Studio. The first time can take 24 hours.',
  livePermissionBlocked: 'YouTube has paused live streaming on your channel. Check YouTube Studio.',
  quotaExceeded: 'Vopicast has reached its YouTube limit for today. Use a stream key instead.',
  userRequestsExceedRateLimit: 'Too many tries in a row. Wait a minute and try again.',
  accessNotConfigured:
    'YouTube is not switched on for this copy of Vopicast yet. Its maker has to enable the YouTube Data API.',
  invalidTitle: 'Give the stream a title of up to 100 letters, without < or >.',
  invalidDescription: 'The description is too long, or it has < or > in it.',
  invalidPrivacy: 'Choose who can watch.',
}
function explain(error, about) {
  const known = reasons[error?.reason]
  if (about === 'thumbnail' && error?.reason === 'forbidden')
    return 'YouTube did not accept the thumbnail. Your channel may need a verified phone number.'
  if (about === 'thumbnail' && !known) return 'YouTube did not accept the thumbnail.'
  // The short code at the end says what went wrong, for anyone asked to help.
  const code = /^\w{1,40}$/.test(error?.reason) ? error.reason : error?.name || 'unknown'
  return known || `YouTube is not answering as expected. Try again in a minute. (${code})`
}
module.exports.explain = explain
