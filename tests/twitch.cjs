// Twitch from signing in to being live, with a stand-in for Twitch itself.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { shell } = require('electron')
let confirmed = false,
  key = 200
const answer = (data, status = 200) => ({ ok: status < 400, status, json: async () => data })
require('../desktop/accounts/twitch-window.cjs').testing = {
  client: { id: 'testclientid' },
  server: 'rtmp://127.0.0.1:19474/app',
  request: async (address) => {
    if (address.endsWith('/device'))
      return answer({
        ...{ verification_uri: 'https://www.twitch.tv/activate', user_code: 'KPLWXTRB' },
        ...{ device_code: 'unit', expires_in: 900, interval: 5 },
      })
    if (address.endsWith('/token'))
      return confirmed
        ? answer({ access_token: 'a', refresh_token: 'r', expires_in: 14000 })
        : answer({ message: 'authorization_pending' }, 400)
    if (address.includes('/users'))
      return answer({ data: [{ id: '1', login: 'ann', display_name: 'Ann' }] })
    if (address.includes('/streams/key')) return answer({ data: [{ stream_key: 'unit' }] }, key)
    return answer({})
  },
}
const { start, run, click, delay, tmp, receive, waitFor } = require('./studio.cjs')('twitch', 60000)
const dialog = () => run(`document.querySelector('.stream')?.innerText || ''`)
async function until(what, check) {
  for (let i = 0; i < 60; i++) {
    if (await check()) return
    await delay(200)
  }
  throw Error('Timed out waiting for ' + what + ': ' + (await dialog()))
}
start(async () => {
  const opened = []
  shell.openExternal = async (url) => opened.push(url)
  await click('Go live')
  await click('Twitch')
  await click('Continue with Twitch')
  await until('the code', async () => /KPLWXTRB/.test(await dialog()))
  assert.deepEqual(opened, ['https://www.twitch.tv/activate'])
  confirmed = true
  await until('the channel', async () => /Ann/.test(await dialog()))
  // Twitch can ask for two-factor sign-in before it gives out a key.
  key = 403
  await click('Start stream')
  await until('the reason', async () => /two-factor/.test(await dialog()))
  key = 200
  receive('rtmp://127.0.0.1:19474/app/unit', 'twitch.flv')
  await delay(600)
  await click('Start stream')
  await waitFor('Sending')
  await delay(3000)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(800)
  assert(fs.statSync(path.join(tmp, 'twitch.flv')).size > 100000)
  const files = fs.readdirSync(tmp).filter((name) => /\.bin$/.test(name))
  assert(files.includes('twitch.bin'), 'The sign-in is remembered')
  await click('Go live')
  await click('Twitch')
  await click('Sign out')
  await until('signing out', async () => /Continue with Twitch/.test(await dialog()))
  assert(!fs.existsSync(path.join(tmp, 'twitch.bin')))
  console.log('Twitch passed')
})
