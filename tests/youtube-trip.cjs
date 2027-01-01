// The whole YouTube trip: sign in, write the details, make a thumbnail, go live without a key,
// see LIVE only when YouTube says so, change the title, end, and come back the next day.
// Google is a stand-in, and the picture goes to this PC.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const processes = require('node:child_process')
const { BrowserWindow, shell } = require('electron')
const standIn = require('./google-stand-in.cjs')
const ADDRESS = 'rtmp://127.0.0.1:19491/live/test'
const sentTo = []
const spawn = processes.spawn
processes.spawn = (file, args = [], options) => {
  const target = args.findIndex((arg) => String(arg).includes('youtube.com'))
  if (target >= 0) {
    sentTo.push(args[target])
    args = args.with(target, ADDRESS)
  }
  return spawn(file, args, options)
}
const hosts = {}
require('../desktop/accounts/youtube-window.cjs').testing = {
  client: { id: 'test-app', secret: 'public' },
  hosts,
}
const { start, run, click, waitFor, delay, receive, tmp } = require('./studio.cjs')(
  'youtube',
  90000,
)
let google
let blocked = true
shell.openExternal = async (url) => {
  // Google's “Access blocked” page never comes back to the app.
  if (blocked) return
  if (url.startsWith(hosts.auth)) google.browser()(url)
}
const text = (selector) => run(`document.querySelector('${selector}')?.innerText||''`)
const badge = async () => (await text('header .state')).split(/\s/)[0]
async function until(what, check) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return
    await delay(150)
  }
  throw Error('Timed out waiting for ' + what)
}
const type = (label, value) =>
  run(
    `{const el=document.querySelector('[aria-label="${label}"]');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
  )
const titled = () => run(`document.querySelector('[aria-label="Title on YouTube"]').value`)
async function shot(name) {
  const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}

start(async () => {
  console.log(tmp)
  google = await standIn()
  Object.assign(hosts, google.hosts)
  receive(ADDRESS, 'first.flv')
  await click('Go live')
  await click('YouTube')
  assert(!(await run(`!!document.querySelector('[name=secret]')`)), 'No key is asked for')
  await shot('1-sign-in')
  await click('Continue with YouTube')
  assert.match(await text('dialog.stream'), /Access blocked/)
  await shot('1b-waiting')
  await click('Cancel sign-in')
  await click('Continue with YouTube')
  blocked = false
  google.fail = { 'GET channels': [403, 'accessNotConfigured'] }
  await click('Start again')
  await until('the reason', async () => (await text('dialog.stream')).includes('YouTube Data API'))
  await shot('1c-failed')
  google.fail = {}
  await click('Try again')
  await until('sign-in', async () => (await text('dialog.stream')).includes('Test channel'))
  assert.equal(await run(`document.querySelector('dialog.stream form').checkValidity()`), false)
  await shot('2-signed-in')
  await type('Title on YouTube', 'Quick title')
  assert.match(await run(`document.querySelector('.about b').innerText`), /Quick title/)
  await click('Description and more')
  await type('Stream title', 'Elden Ring: first boss <3')
  await type('Stream description', 'My first stream.\nCome and say hi.')
  await click('Design one')
  await type('Words on the thumbnail', 'FIRST BOSS')
  await until('thumbnail', () => run(`!!document.querySelector('dialog.details .thumb img')`))
  await delay(300)
  await shot('3-details')
  await click('Save')
  assert.equal(await titled(), 'Elden Ring: first boss 3')
  await delay(300)
  await shot('4-ready')
  await click('Start stream')
  await waitFor('Sending')
  await delay(500)
  assert.equal(await badge(), 'SENDING')
  assert.match(await text('.liveCheck'), /do not need to press anything/)
  assert.equal(await run(`!!document.querySelector('.thumb em')`), false, 'Not live yet')
  await shot('5-starting')

  const show = google.broadcasts['video-1']
  assert.equal(show.status.privacyStatus, 'unlisted')
  assert.equal(show.snippet.description, 'My first stream.\nCome and say hi.')
  const thumbnail = google.thumbnails['video-1']
  assert.equal(thumbnail.readUInt16BE(0), 0xffd8, 'The thumbnail is a JPEG')
  fs.writeFileSync(path.join(tmp, 'thumbnail.jpg'), thumbnail)
  show.state = 'live'
  await until('LIVE', async () => (await badge()) === 'LIVE')
  assert.match(await text('.liveCheck'), /live on YouTube/)
  await delay(900)
  await shot('6-live')
  const asked = google.calls.length
  await delay(6000)
  assert.equal(google.calls.length, asked, 'Stops asking YouTube once live')

  await click('Edit YouTube details')
  await type('Stream title', 'Elden Ring: second boss')
  await shot('7-edit-live')
  // Making a thumbnail during a stream must not hold up the picture.
  await click('Design one')
  // A picture of their own, added by hand.
  await click('A picture')
  await run(`new Promise((done)=>{const c=document.createElement('canvas');c.width=c.height=1200;
    const g=c.getContext('2d');g.fillStyle='#ff00ff';g.fillRect(0,0,1200,1200);
    c.toBlob((b)=>{const box=new DataTransfer();box.items.add(new File([b],'Boss.png',{type:'image/png'}));
    const el=document.querySelector('.maker input[type=file]');el.files=box.files;
    el.dispatchEvent(new Event('change',{bubbles:true}));done(1)})})`)
  await until('the own picture', () =>
    run(`!!document.querySelector('.maker .library [aria-pressed=true]')`),
  )
  await run(
    `window.slow=[];new PerformanceObserver((l)=>l.getEntries().forEach((e)=>slow.push(Math.round(e.duration)))).observe({entryTypes:['longtask']});0`,
  )
  await type('Words on the thumbnail', 'SECOND BOSS')
  for (const name of ['Iris', 'Ember', 'Tide', 'Ember']) await click(name)
  const slow = await run('slow')
  console.log('Longest hold-ups while making thumbnails (ms):', slow)
  await shot('7b-from-stream')
  await click('Update on YouTube')
  await until('new title', () => show.snippet.title === 'Elden Ring: second boss')
  assert.deepEqual(show.snippet.tags, ['kept'])
  await until('the new thumbnail', () => !google.thumbnails['video-1'].equals(thumbnail))
  fs.writeFileSync(path.join(tmp, 'thumbnail-2.jpg'), google.thumbnails['video-1'])
  await click('■ End stream')
  await waitFor('Preview')
  await until('the end on YouTube', () => show.state === 'complete')

  // The next day.
  // From outside, because the window stops a page that reloads itself.
  BrowserWindow.getAllWindows()[0].webContents.reload()
  await delay(2500)
  receive(ADDRESS, 'second.flv')
  await delay(500)
  await click('Go live')
  await click('YouTube')
  assert.equal(await titled(), 'Elden Ring: second boss')
  assert(await run(`!!document.querySelector('dialog.stream .cover img')`), 'Thumbnail kept')
  google.fail = { 'POST liveBroadcasts': [403, 'liveStreamingNotEnabled'] }
  await click('Start stream')
  await until('the reason', async () => (await text('dialog.stream')).includes('24 hours'))
  await shot('8-not-enabled')
  google.fail = {}
  await click('Start stream')
  await waitFor('Sending')
  assert.equal(await badge(), 'SENDING', 'Each stream is checked again')
  await click('■ End stream')
  await waitFor('Preview')
  await until('clean-up', () => google.broadcasts['video-2'].state === 'deleted')
  assert.equal(google.streams, 1)
  assert.deepEqual(sentTo, Array(2).fill('rtmps://a.rtmps.youtube.com/live2/' + standIn.KEY))
  const stored = fs.readFileSync(path.join(tmp, 'youtube.bin'))
  assert(!stored.includes('refresh-') && !stored.includes('access-'), 'Not encrypted')
  assert(
    !(await run('document.documentElement.outerHTML')).includes(standIn.KEY),
    'Key stays hidden',
  )
  // The buttons must stay in reach in the smallest window.
  const win = BrowserWindow.getAllWindows()[0]
  await click('Go live')
  await click('YouTube')
  await shot('9-compact')
  await run(`document.documentElement.dataset.appearance='day';0`)
  await delay(400)
  await shot('9b-light')
  await run(`document.documentElement.dataset.appearance='night';0`)
  win.setSize(820, 560)
  await delay(500)
  await shot('10-small')
  await click('Description and more')
  await delay(300)
  await shot('11-small-details')
  await click('Close details')
  await click('Sign out')
  await until('sign-out', async () => (await text('dialog.stream')).includes('Sign in once'))
  assert.deepEqual(google.revoked, ['refresh-2'])
  assert(!fs.existsSync(path.join(tmp, 'youtube.bin')))
  await click('Use a stream key instead')
  assert(await run(`!!document.querySelector('[name=secret]')`))
  console.log('YouTube trip passed')
})
