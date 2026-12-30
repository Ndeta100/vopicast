// Every kind of stream offers its own scenes, and nobody talks unheard without being told.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow, desktopCapturer, screen } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, waitFor, delay, tmp } = require('./studio.cjs')('scenes')
const { share } = require('./stand-ins.cjs')

const shot = async (name) => {
  const image = await BrowserWindow.getAllWindows()
    .find((win) => win.getTitle().includes('Vopicast') && !win.getTitle().includes('wide game'))
    .webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}
const names = () =>
  run("[...document.querySelectorAll('.scenes button')].map((b) => b.getAttribute('aria-label'))")
const note = () => run("document.querySelector('.heard')?.innerText || ''")
const chosen = () => run("document.querySelector('.scenes [aria-pressed=true]')?.dataset.scene")
const pixel = (x, y) =>
  run(
    `[...document.querySelector('.stage canvas').getContext('2d').getImageData(${x * 1.5},${y * 1.5},1,1).data].slice(0,3)`,
  )

start(async () => {
  console.log(tmp)
  const studio = BrowserWindow.getAllWindows()[0]
  await shot('1-games-off')
  assert.deepEqual((await names())[1], 'Gameplay')
  await click('Chatting')
  await shot('2-chatting-off')
  assert.deepEqual((await names())[1], 'Just chatting')
  await click('Tutorials')
  await shot('3-tutorials-off')
  assert((await names()).includes('Screen only'))
  await click('Games')

  // A very wide game: red on the left, green in the middle, blue on the right.
  const game = new BrowserWindow({
    ...{ width: 1290, height: 540, x: 20, y: 20, frame: false, show: false },
    webPreferences: { backgroundThrottling: false },
  })
  await game.loadURL(
    'data:text/html,' +
      encodeURIComponent(
        `<title>Vopicast wide game</title><body style="margin:0;height:100vh;background:linear-gradient(90deg,#d01818 12%,#18a040 12% 88%,#2030e0 88%)"><p>`,
      ) +
      '<script>setInterval(()=>document.querySelector("p").textContent=Date.now(),40)</script>',
  )
  game.showInactive()
  await delay(600)
  await share({ run, click, delay }, 'Vopicast wide game')
  await delay(1500)
  assert.equal(await chosen(), 'mix')
  await click('Camera · Off')
  await click('Mic · Off')
  await delay(900)
  await shot('4-wide')
  assert((await pixel(40, 200))[1] > 100, 'A very wide game fills the picture by itself')

  const { left, top, width } = await run(
    `(({left,top,width})=>({left,top,width}))(document.querySelector('.stage').getBoundingClientRect())`,
  )
  const mouse = (type, x) =>
    studio.webContents.sendInputEvent({
      ...{ type, x: Math.round(left + x), y: Math.round(top + 60), button: 'left', clickCount: 1 },
    })
  mouse('mouseDown', width * 0.5)
  mouse('mouseMove', width * 0.7)
  mouse('mouseMove', width * 0.95)
  mouse('mouseUp', width * 0.95)
  await delay(400)
  assert((await pixel(40, 200))[0] > 150, 'Dragging should reveal the left side')
  await shot('5-filled')
  await click('Show whole screen')
  await delay(400)
  const bar = await pixel(640, 30)
  assert(Math.max(...bar) > 24, 'The space above a wide game is still black: ' + bar)
  assert((await pixel(40, 360))[0] > 150, 'The whole game should be visible')
  for (const [name, id] of [
    ['Side by side', 'duo'],
    ['Just chatting', 'camera'],
    ['Stream ending', 'end'],
    ['Be right back', 'break'],
  ]) {
    await click(name)
    assert.equal(await chosen(), id)
    await delay(500)
    await shot('6-' + id)
  }

  assert.equal(await note(), '', 'The note only matters while live or recording')
  await click('Record')
  await waitFor('Recording')
  await delay(400)
  assert.match(await note(), /Nobody can hear you/)
  await shot('7-unheard')
  await click('Show Gameplay')
  assert.equal(await chosen(), 'mix')
  assert.equal(await note(), '')
  await click('Mute Microphone')
  assert.match(await note(), /You are muted/)
  await click('Unmute')
  assert.equal(await note(), '')
  await click('Mic · On')
  assert.match(await note(), /microphone is off/)
  await click('■ Stop recording')
  await waitFor('Preview')
  await click('Toggle theme')
  await shot('8-light')
  await click('Customize')
  await shot('9-designer')
  await run("document.querySelector('dialog[open]').close()")

  // The studio must not appear in a picture of the whole screen while something is shared.
  async function seen() {
    const { bounds, size, scaleFactor } = screen.getDisplayMatching(studio.getBounds())
    const [display] = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: size.width * scaleFactor, height: size.height * scaleFactor },
    })
    const at = studio.getBounds()
    const cut = (n) => Math.round(n * scaleFactor)
    const piece = display.thumbnail.crop({
      ...{ x: cut(at.x - bounds.x + 40), y: cut(at.y - bounds.y + 70), width: 300, height: 8 },
    })
    const data = piece.toBitmap()
    let pink = 0
    for (let i = 0; i < data.length; i += 4)
      if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] > 200) pink++
    return pink / (data.length / 4)
  }
  // The last part photographs the real screen, so it needs a window that can be seen.
  if (!process.env.VOPICAST_WATCH) {
    game.destroy()
    return console.log('Scenes passed, without the photo of the screen: set VOPICAST_WATCH=1')
  }
  await run(
    `document.body.insertAdjacentHTML('beforeend','<i id=mark style="position:fixed;inset:56px 0 auto;height:60px;background:#f0f;z-index:99"></i>');0`,
  )
  studio.moveTop()
  await delay(700)
  const hidden = await seen()
  await click('Screen · On')
  await delay(700)
  studio.moveTop()
  await delay(400)
  const shown = await seen()
  console.log('Studio in a picture of the screen: sharing', hidden, 'not sharing', shown)
  assert(shown > 0.9, 'The check itself could not see the window')
  assert.equal(hidden, 0, 'Viewers can see the studio')
  game.destroy()
  console.log('Scenes passed')
})
