// Choose TikTok, stream an upright picture to a stand-in for its server, and check what arrives.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, delay, tmp, receive, waitFor, decode } = require('./studio.cjs')(
  'tiktok',
  75000,
)

start(async () => {
  console.log(tmp)
  const studio = BrowserWindow.getAllWindows()[0]
  const shot = async (name) =>
    fs.writeFileSync(
      path.join(tmp, name + '.png'),
      (await studio.webContents.capturePage()).toPNG(),
    )
  const size = () =>
    run(`(({width,height})=>[width,height])(document.querySelector('.stage canvas'))`)
  const type = (selector, value) =>
    run(
      `{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
    )
  await click('Camera · Off')
  await delay(500)
  assert.deepEqual(await size(), [1920, 1080])
  // A key in the form TikTok hands out, with more after a question mark.
  receive('rtmp://127.0.0.1:19461/tiktok/stream-1?expire=1&sign=a', 'tall.flv')
  await delay(700)
  await click('Go live')
  await click('TikTok')
  assert.deepEqual(await size(), [1080, 1920], 'TikTok makes the picture upright')
  assert.equal(await run(`!!document.querySelector('.stream [name=remember]')`), false)
  await type('.stream input[type=url]', 'rtmp://127.0.0.1:19461/tiktok/')
  await run(`document.querySelector('[name=secret]').value='stream-1?expire=1&sign=a';0`)
  await delay(300)
  await shot('1-go-live')
  await click('Start stream')
  await waitFor('Sending')
  await delay(4000)
  await shot('2-live')
  assert.match(await run(`document.querySelector('footer').innerText`), /TikTok.*1080 × 1920/s)
  assert.equal(
    await run(
      `[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Tall picture').disabled`,
    ),
    true,
    'The picture keeps its shape while it is sent',
  )
  await click('Starting soon')
  await delay(2500)
  await shot('3-card')
  await click('■ End stream')
  await delay(2500)
  // Any other size would not divide into whole pictures.
  const frames = await decode(
    path.join(tmp, 'tall.flv'),
    ...['-vf', 'scale=iw/20:ih/20', '-f', 'rawvideo', '-pix_fmt', 'gray'],
  )
  assert.equal(frames.length % (54 * 96), 0, 'The video is 1080 by 1920')
  const count = frames.length / (54 * 96)
  console.log('pictures received', count)
  assert(count > 60, 'Pictures keep arriving, also without a graphics card')
  await click('Go live')
  await click('Twitch')
  assert.deepEqual(await size(), [1920, 1080], 'Other platforms are wide again')
  await click('Cancel')
  await click('Tall picture')
  await click('New scene')
  await delay(500)
  await shot('4-editor')
  await click('Close editor')
  console.log('TikTok passed')
})
