// A newcomer's whole trip on YouTube: paste a key, go live, check the page, and come back later.
// The stream goes to this PC instead of YouTube, and no browser opens.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const processes = require('node:child_process')
const { BrowserWindow, shell } = require('electron')
const ADDRESS = 'rtmp://127.0.0.1:19489/live'
const KEY = 'abcd-1234-efgh-5678-ijkl'
const sentTo = []
const spawn = processes.spawn
processes.spawn = (file, args = [], options) => {
  const target = args.findIndex((arg) => String(arg).includes('youtube.com'))
  if (target >= 0) {
    sentTo.push(args[target])
    args = args.with(target, ADDRESS + '/test')
  }
  return spawn(file, args, options)
}
// Without Google's file, as for anyone who builds the app from its code.
require('../desktop/accounts/youtube-window.cjs').testing = { client: null }
const { start, run, click, waitFor, delay, receive, tmp } = require('./studio.cjs')('first-stream')
const opened = []
shell.openExternal = async (url) => opened.push(url)
const text = (selector) => run(`document.querySelector('${selector}')?.innerText||''`)
const badge = async () => (await text('header .state')).split(/\s/)[0]
async function shot(name) {
  const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}

start(async () => {
  console.log(tmp)
  receive(ADDRESS + '/test', 'first.flv')
  await click('Go live')
  await click('YouTube')
  assert.match(await text('dialog.stream'), /Get my key from YouTube/)
  await click('Get my key from YouTube')
  assert.deepEqual(opened, ['https://www.youtube.com/live_dashboard'])
  await shot('no-key')
  await run(`document.querySelector('[name=secret]').value='${KEY}';0`)
  await click('Start stream')
  await waitFor('Sending')
  await delay(500)
  // Nobody has seen it on YouTube yet, so Vopicast must not say LIVE.
  assert.equal(await badge(), 'SENDING')
  assert.match(await text('.liveCheck'), /press Go live in YouTube Studio/)
  await shot('sending')
  await click('Open YouTube')
  assert.equal(opened.length, 2)
  await click("Yes, I'm live")
  assert.equal(await badge(), 'LIVE')
  assert.equal(await text('.liveCheck'), '')
  await click('■ End stream')
  await waitFor('Preview')

  // Close and come back, as if it were the next day.
  // From outside, because the window stops a page that reloads itself.
  BrowserWindow.getAllWindows()[0].webContents.reload()
  await delay(2500)
  receive(ADDRESS + '/test', 'second.flv')
  await delay(500)
  await click('Go live')
  assert.match(await text('dialog.stream'), /Your YouTube key is saved/)
  assert.equal(await run('document.activeElement.innerText'), 'YouTube')
  await shot('saved')
  await click('Start stream')
  await waitFor('Sending')
  assert.equal(await badge(), 'SENDING', 'Each stream has to be checked again')
  await click('■ End stream')
  await waitFor('Preview')
  assert.deepEqual(sentTo, Array(2).fill('rtmps://a.rtmps.youtube.com/live2/' + KEY))
  assert(!fs.readFileSync(path.join(tmp, 'destination.bin')).includes('abcd-1234'), 'Not encrypted')
  await click('Go live')
  await click('Change')
  assert(await run(`!!document.querySelector('[name=secret]')`))
  await run(`document.querySelector('dialog.stream').close();0`)
  await delay(300)
  await click('Go live')
  await click('Forget this key')
  assert.match(await text('dialog.stream'), /Get my key from YouTube/)
  console.log('First stream passed')
})
