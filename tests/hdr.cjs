// Highlights in an HDR game must keep their detail, and ordinary pictures must not change at all.
// Needs Windows HDR on for the main screen.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
const { start, run, click, waitFor, delay, decode, tmp } = require('./studio.cjs')('hdr')
const { share } = require('./stand-ins.cjs')

const bars = () =>
  run(
    `(()=>{const c=document.querySelector('.stage canvas');const x=c.getContext('2d');return [...Array(8).keys()].map(i=>x.getImageData((i+.5)*c.width/8,c.height/2,1,1).data[1])})()`,
  )
const converted = () => run('window.__hdr ?? 0')
const rising = (values) => values.every((v, i) => !i || v > values[i - 1] + 2)

start(async () => {
  console.log(tmp)
  await run(
    `window.addEventListener('message',(e)=>{if(e.data instanceof VideoFrame)window.__hdr=(window.__hdr??0)+1});0`,
  )
  const card = new BrowserWindow({
    ...{ width: 800, height: 450, x: 40, y: 40, frame: false, show: false, useContentSize: true },
    webPreferences: { backgroundThrottling: false },
  })
  await card.loadFile(path.join(__dirname, 'hdr-card.html'), { hash: 'plain' })
  card.showInactive()
  await delay(500)
  await share({ run, click, delay }, 'Vopicast HDR test')
  await delay(2500)
  assert((await converted()) > 30, 'The helper sent no pictures. Is Windows HDR on?')
  const plain = await bars()
  console.log('ordinary picture', plain.join(' '))
  for (const [i, want] of [137, 188, 225, 255].entries())
    assert(Math.abs(plain[i] - want) <= 3, `Bar ${i + 1} should be ${want}, not ${plain[i]}`)

  await run('0')
  await card.webContents.executeJavaScript("location.hash='bright';0")
  await delay(2500)
  const bright = await bars()
  console.log('HDR picture     ', bright.join(' '))
  assert(rising(bright), 'Highlights were cut off: ' + bright)
  assert(Math.abs(bright[0] - plain[0]) <= 2, 'Dark tones changed')

  // Every step must survive the recording too.
  await click('Record')
  await waitFor('Recording')
  await delay(2500)
  card.setContentSize(1000, 560)
  await delay(1500)
  const resized = await bars()
  assert(rising(resized), 'Lost after changing size: ' + resized)
  const before = await converted()
  await delay(1000)
  console.log('pictures a second', (await converted()) - before)
  assert((await converted()) - before > 20, 'Pictures stopped after changing size')
  const image = await BrowserWindow.getAllWindows()
    .find((win) => win !== card)
    .webContents.capturePage()
  fs.writeFileSync(path.join(tmp, 'studio.png'), image.toPNG())

  // Sound can be switched while sharing.
  const sound = () => run("document.querySelector('.sound input').checked")
  assert(await sound(), 'Game sound should be on for games')
  await run("document.querySelector('.sound input').click();0")
  await delay(500)
  assert(!(await sound()))
  await run("document.querySelector('.sound input').click();0")
  await delay(1500)
  assert(await sound(), 'Game sound did not come back while sharing')
  const after = await converted()
  await delay(500)
  assert((await converted()) > after, 'Changing sound stopped the picture')

  await click('■ Stop recording')
  await waitFor('Preview')
  const raw = ['-ss', '1', '-frames:v', '1', '-vf', 'scale=80:45:flags=area', '-pix_fmt', 'gray']
  const pixels = await decode(path.join(tmp, 'sample.mp4'), ...raw, '-f', 'rawvideo')
  const saved = [...Array(8).keys()].map((i) => pixels[22 * 80 + i * 10 + 5])
  console.log('recorded        ', saved.join(' '))
  assert(rising(saved), 'Highlights were lost in the recording: ' + saved)

  // Closing the window ends the source like any other.
  card.destroy()
  await delay(2500)
  assert(await run(`!!document.querySelector('[aria-label="Screen · Off"]')`), 'Still on')
  console.log('HDR passed')
})
