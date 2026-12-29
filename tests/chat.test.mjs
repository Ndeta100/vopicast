import test from 'node:test'
import assert from 'node:assert/strict'
import { channelName, connectChat, parse, toAlert } from '../app/chat/twitch.mjs'
import { wrap } from '../app/media/frame.mjs'
import { logoBox } from '../app/media/overlay.mjs'

test('Channel names work as a name, a mention or a link', () => {
  for (const text of ['Vopicast', '@vopicast', ' https://www.twitch.tv/vopicast/videos?x=1 '])
    assert.equal(channelName(text), 'vopicast')
  for (const text of ['', 'two words', 'a\r\nJOIN #b', 'x'.repeat(40)])
    assert.equal(channelName(text), '')
})

test('Chat lines are read with their tags', () => {
  const event = parse(
    '@display-name=Ann;color=#FF0000;system-msg=hi\\sthere\\:ok :ann!ann@ann.tmi.twitch.tv PRIVMSG #c :hello :) there',
  )
  assert.equal(event.command, 'PRIVMSG')
  assert.equal(event.user, 'ann')
  assert.equal(event.text, 'hello :) there')
  assert.equal(event.tags['system-msg'], 'hi there;ok')
  assert.deepEqual(parse('PING :tmi.twitch.tv').text, 'tmi.twitch.tv')
})

const notice = (id, extra = '') =>
  `@display-name=Ann;login=ann;msg-id=${id}${extra} :tmi.twitch.tv USERNOTICE #c`

test('Subs, gifts, cheers and raids become alerts and ordinary messages do not', () => {
  const text = (line) => toAlert(parse(line))?.text
  assert.equal(text(notice('sub')), 'just subscribed')
  assert.equal(text(notice('resub', ';msg-param-cumulative-months=6')), 'subscribed for 6 months')
  assert.equal(text(notice('raid', ';msg-param-viewerCount=1200')), 'is raiding with 1,200 viewers')
  assert.equal(text('@bits=1 :ann!a@a PRIVMSG #c :cheer1'), 'cheered 1 bit')
  assert.equal(text(':ann!a@a PRIVMSG #c :hello'), undefined)
  assert.equal(text(notice('announcement')), undefined)
})

class FakeSocket {
  static all = []
  sent = []
  readyState = 1
  constructor() {
    FakeSocket.all.push(this)
    queueMicrotask(() => this.onopen())
  }
  send(line) {
    this.sent.push(line)
  }
  say(line) {
    this.onmessage({ data: line + '\r\n' })
  }
  close() {
    this.readyState = 3
    this.onclose?.()
  }
}
function session() {
  const seen = { states: [], messages: [], alerts: [], removed: [] }
  const close = connectChat({
    channel: 'c',
    onState: (state) => seen.states.push(state),
    onMessage: (message) => seen.messages.push(message),
    onAlert: (alert) => seen.alerts.push(alert),
    onRemove: (match) => seen.removed.push(match),
    Socket: FakeSocket,
  })
  return { ...seen, close, socket: FakeSocket.all.at(-1) }
}

test('Chat joins without an account, answers pings and reports removals', async () => {
  const { states, messages, removed, close, socket } = session()
  await Promise.resolve()
  assert(socket.sent.some((line) => /^NICK justinfan\d+$/.test(line)))
  assert(!socket.sent.some((line) => /PASS|PRIVMSG/.test(line)))
  socket.say('@room-id=1 :tmi.twitch.tv ROOMSTATE #c')
  assert.deepEqual(states, ['joining', 'on'])
  socket.say('PING :tmi.twitch.tv')
  assert.equal(socket.sent.at(-1), 'PONG :tmi.twitch.tv')
  socket.say('@id=7;color=#000080 :ann!a@a PRIVMSG #c :hi')
  assert.equal(messages[0].text, 'hi')
  assert.notEqual(messages[0].color, '#000080', 'dark names must stay readable')
  socket.say('@target-msg-id=7 :tmi.twitch.tv CLEARMSG #c :hi')
  assert(removed[0](messages[0]))
  socket.say(':tmi.twitch.tv CLEARCHAT #c :ann')
  assert(removed[1](messages[0]) && !removed[1]({ login: 'bob' }))
  close()
})

test('A batch of gifts is one alert', async () => {
  const { alerts, close, socket } = session()
  await Promise.resolve()
  socket.say(notice('submysterygift', ';msg-param-mass-gift-count=2'))
  for (let i = 0; i < 3; i++) socket.say(notice('subgift', ';msg-param-recipient-display-name=Bob'))
  assert.deepEqual(
    alerts.map((alert) => alert.text),
    ['gifted 2 subs', 'gifted a sub to Bob'],
  )
  close()
})

test('Chat reconnects after an interruption but not after closing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { states, close, socket } = session()
  const before = FakeSocket.all.length
  socket.close()
  assert.equal(states.at(-1), 'retry')
  t.mock.timers.tick(2500)
  assert.equal(FakeSocket.all.length, before + 1)
  close()
  t.mock.timers.tick(60000)
  assert.equal(FakeSocket.all.length, before + 1)
})

test('Chat text wraps, breaks long words and stops at the limit', () => {
  const measure = (text) => text.length
  assert.deepEqual(wrap(measure, 'one two three', 7, 3), ['one two', 'three'])
  assert.deepEqual(wrap(measure, 'abcdefghij', 4, 3), ['abcd', 'efgh', 'ij'])
  const cut = wrap(measure, 'a b c d e f', 1, 3)
  assert.equal(cut.length, 3)
  assert.equal(cut[2], '…')
})

test('A logo stays inside the picture in every corner', () => {
  for (const logoCorner of ['Top left', 'Top right', 'Bottom left', 'Bottom right'])
    for (const size of [
      { width: 900, height: 200 },
      { width: 10, height: 900 },
    ]) {
      const { x, y, w, h } = logoBox({ logoCorner, logoSize: 300 }, size)
      assert(x >= 0 && y >= 0 && x + w <= 1280 && y + h <= 720)
      assert(Math.abs(w / h - size.width / size.height) < 0.001)
    }
})
