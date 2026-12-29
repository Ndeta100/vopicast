// Reads public Twitch chat without an account. It can never post.
const SERVER = 'wss://irc-ws.chat.twitch.tv:443'
const colors = ['#ff8a80', '#ffd180', '#a7f3c1', '#80d8ff', '#b4a7ff', '#ff9ecb']
const escapes = { s: ' ', ':': ';', '\\': '\\', r: '', n: ' ' }

// Accepts a name, @name or a link to the channel.
export function channelName(text) {
  const name = text
    .trim()
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.|m\.)?twitch\.tv\//, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '')
  return /^[a-z0-9_]{2,25}$/.test(name) ? name : ''
}

export function parse(line) {
  const [, rawTags, user, command, params = ''] =
    line.match(/^(?:@(\S+) )?(?::(\S+) )?(\S+)(?: (.*))?$/) || []
  const tags = {}
  for (const pair of (rawTags || '').split(';')) {
    const at = pair.indexOf('=')
    if (at > 0)
      tags[pair.slice(0, at)] = pair
        .slice(at + 1)
        .replace(/\\(.?)/g, (_, code) => escapes[code] ?? code)
  }
  const cut = params.startsWith(':') ? 0 : params.indexOf(' :')
  const text = cut < 0 ? '' : params.slice(cut + (cut ? 2 : 1))
  return { tags, user: user?.split('!')[0] || '', command, text }
}

// Dark name colors disappear on a dark background.
function readable(color, name) {
  const value = /^#[0-9a-f]{6}$/i.test(color) ? parseInt(color.slice(1), 16) : -1
  const light = (0.3 * (value >> 16) + 0.59 * ((value >> 8) & 255) + 0.11 * (value & 255)) / 255
  if (value >= 0 && light > 0.45) return color
  let sum = 0
  for (const letter of name) sum += letter.codePointAt(0)
  return colors[sum % colors.length]
}

const count = (n, one) => `${Number(n).toLocaleString('en-US')} ${one}${Number(n) === 1 ? '' : 's'}`

export function toAlert({ command, tags, user }) {
  const title = tags['display-name'] || user || 'Someone'
  if (command === 'PRIVMSG')
    return +tags.bits > 0
      ? { kind: 'cheer', title, text: `cheered ${count(tags.bits, 'bit')}` }
      : null
  if (command !== 'USERNOTICE') return null
  const param = (name) => tags['msg-param-' + name]
  switch (tags['msg-id']) {
    case 'sub':
      return { kind: 'sub', title, text: 'just subscribed' }
    case 'resub':
      return {
        kind: 'sub',
        title,
        text: `subscribed for ${count(param('cumulative-months') || 1, 'month')}`,
      }
    case 'subgift':
      return {
        kind: 'gift',
        title,
        text: `gifted a sub to ${param('recipient-display-name') || 'a viewer'}`,
      }
    case 'submysterygift':
      return { kind: 'gift', title, text: `gifted ${count(param('mass-gift-count') || 1, 'sub')}` }
    case 'raid':
      return {
        kind: 'raid',
        title: param('displayName') || title,
        text: `is raiding with ${count(param('viewerCount') || 1, 'viewer')}`,
      }
    default:
      return null
  }
}

export function connectChat({
  channel,
  onState,
  onMessage,
  onAlert,
  onRemove,
  server = SERVER,
  Socket = WebSocket,
}) {
  let socket,
    retry,
    joining,
    heard = 0,
    failures = 0,
    closed = false
  const gifts = new Map()

  function receive(line) {
    const event = parse(line)
    const { command, tags, user, text } = event
    if (command === 'PING') return socket.send('PONG :' + text)
    if (command === 'RECONNECT') return socket.close()
    if (command === 'ROOMSTATE') {
      clearTimeout(joining)
      failures = 0
      return onState('on')
    }
    if (command === 'CLEARMSG') return onRemove((m) => m.id === tags['target-msg-id'])
    if (command === 'CLEARCHAT') return onRemove((m) => !text || m.login === text)
    if (command === 'PRIVMSG') {
      const name = tags['display-name'] || user
      onMessage({
        id: tags.id,
        login: user,
        name,
        color: readable(tags.color, name),
        text: text.replace(/^\x01ACTION (.*)\x01$/, '$1'),
        at: performance.now(),
      })
    }
    const alert = toAlert(event)
    if (!alert) return
    // A batch of gifts arrives as one summary and then one event per person. Show the summary.
    if (tags['msg-id'] === 'submysterygift')
      gifts.set(tags.login, {
        left: +tags['msg-param-mass-gift-count'] || 1,
        until: Date.now() + 60000,
      })
    if (tags['msg-id'] === 'subgift') {
      const batch = gifts.get(tags.login)
      if (batch && batch.left-- > 0 && Date.now() < batch.until) return
    }
    onAlert(alert)
  }

  function open() {
    const current = (socket = new Socket(server))
    heard = Date.now()
    current.onopen = () => {
      current.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
      current.send('NICK justinfan' + Math.floor(10000 + Math.random() * 80000))
      current.send('JOIN #' + channel)
      // Twitch stays silent about channels that do not exist.
      joining = setTimeout(() => {
        close()
        onState('missing')
      }, 10000)
    }
    current.onmessage = ({ data }) => {
      if (closed || current !== socket) return
      heard = Date.now()
      data.split('\r\n').filter(Boolean).forEach(receive)
    }
    current.onclose = () => {
      clearTimeout(joining)
      if (closed || current !== socket) return
      onState('retry')
      retry = setTimeout(open, Math.min(30000, 1000 * 2 ** ++failures))
    }
  }
  // A sleeping PC or dropped Wi-Fi can leave a connection that looks open.
  const pulse = setInterval(() => {
    if (socket.readyState !== 1) return
    if (Date.now() - heard > 90000) return socket.close()
    socket.send('PING :vopicast')
  }, 30000)

  function close() {
    closed = true
    clearTimeout(retry)
    clearTimeout(joining)
    clearInterval(pulse)
    socket.close()
  }
  onState('joining')
  open()
  return close
}
