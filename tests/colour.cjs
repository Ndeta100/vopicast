// Known colours in a real window must look the same in the recording.
// Run it with Windows HDR off and on. Check the Windows setting yourself, because Electron's
// own report of it is not reliable.
// COLOUR_SOURCE=screen captures the whole display, covered by the test card so nothing else shows.
const assert = require('node:assert/strict')
const path = require('node:path')
const { BrowserWindow, desktopCapturer } = require('electron')
const { start, run, click, waitFor, delay, decode, tmp } = require('./studio.cjs')('colour')
const whole = process.env.COLOUR_SOURCE === 'screen'
const COLOURS = ['#ffffff', '#808080', '#202020', '#c03030', '#30a040', '#3050c0', '#e0b020']
start(async () => {
  const card = new BrowserWindow({
    width: 1280,
    height: 720,
    frame: false,
    useContentSize: true,
    fullscreen: whole,
    alwaysOnTop: whole,
  })
  const bars = COLOURS.map((c) => `<i style="flex:1;background:${c}"></i>`).join('')
  // The moving line keeps new frames coming.
  const html = `<title>Vopicast colour test</title><body style="margin:0;height:100vh;display:flex">${bars}
    <b style="position:fixed;top:0;width:9px;height:9px;background:#fff"></b>
    <script>const b=document.querySelector('b');setInterval(()=>b.style.left=Date.now()%900+'px',16)</script>`
  await card.loadURL('data:text/html,' + encodeURIComponent(html))
  await click('Screen · Off')
  await delay(500)
  const [display] = await desktopCapturer.getSources({ types: ['screen'] })
  await click(whole ? display.name : 'Vopicast colour test')
  await delay(1500)
  await click('Gameplay')
  await click('Record')
  await waitFor('Recording')
  await delay(3000)
  card.destroy()
  await click('■ Stop recording')
  await waitFor('Preview')
  // The middle row is always inside the picture, even on an ultrawide screen.
  const raw = ['-frames:v', '1', '-vf', 'scale=70:40:flags=area', '-pix_fmt', 'rgb24']
  const pixels = await decode(path.join(tmp, 'sample.mp4'), '-ss', '1.5', ...raw, '-f', 'rawvideo')
  let worst = 0
  COLOURS.forEach((colour, i) => {
    const at = (20 * 70 + i * 10 + 5) * 3
    const got = [...pixels.subarray(at, at + 3)]
    const want = [1, 3, 5].map((n) => parseInt(colour.slice(n, n + 2), 16))
    const off = Math.max(...got.map((v, n) => Math.abs(v - want[n])))
    worst = Math.max(worst, off)
    console.log(colour, 'recorded', got.join(','), 'wanted', want.join(','), 'off by', off)
  })
  assert(worst <= 16, 'Colours changed by up to ' + worst + ' of 255')
})
