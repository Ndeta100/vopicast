// Zoom in to read: the key is taken, and viewers see the part around the mouse at twice the size.
// Shares the main screen with this window only. The mouse is pretended, and no picture is saved.
const assert = require('node:assert/strict')
const { app, desktopCapturer, globalShortcut, screen, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
const { start, run, click, delay } = require('./studio.cjs')('closeup', 60000)
const W = 96,
  H = 54

const grey = (data) => {
  const out = []
  for (let i = 0; i < data.length; i += 4) out.push(data[i] + data[i + 1] + data[i + 2])
  return out
}
// 1 for the same picture, whatever its brightness.
function alike(a, b) {
  const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length
  const [ma, mb] = [mean(a), mean(b)]
  let ab = 0,
    aa = 0,
    bb = 0
  a.forEach((n, i) => {
    ab += (n - ma) * (b[i] - mb)
    aa += (n - ma) ** 2
    bb += (b[i] - mb) ** 2
  })
  return ab / Math.sqrt(aa * bb)
}

start(async () => {
  const main = screen.getPrimaryDisplay()
  const { bounds } = main
  let mouse = { x: 0.2, y: 0.5 }
  screen.getCursorScreenPoint = () => ({
    x: Math.round(bounds.x + mouse.x * bounds.width),
    y: Math.round(bounds.y + mouse.y * bounds.height),
  })
  const studio = BrowserWindow.getAllWindows()[0]
  const key = 'Control+Shift+F12'
  console.log('Key registered', globalShortcut.isRegistered(key))
  const press = () => studio.webContents.send('studio:shortcut', 'read')
  const said = () => run('document.body.innerText')

  press()
  await delay(300)
  assert.match(await said(), /Share your screen first/)

  const sources = await desktopCapturer.getSources({ types: ['screen'] })
  const all = screen.getAllDisplays()
  const { nameOf } = require('../desktop/capture/displays.cjs')
  await click('Screen · Off')
  await delay(500)
  await click(
    nameOf(sources.find(({ display_id: id }) => id === String(main.id)) ?? sources[0], all),
  )
  await delay(3000)

  const program = async () =>
    grey(
      await run(`{const c=new OffscreenCanvas(${W},${H}).getContext('2d');c.imageSmoothingQuality='high'
        c.drawImage(document.querySelector('.stage canvas'),0,0,${W},${H});Array.from(c.getImageData(0,0,${W},${H}).data)}`),
    )
  // The same part, cut from a picture that Windows takes of the screen.
  async function part(middle) {
    const size = { width: bounds.width, height: bounds.height }
    const shots = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size })
    const shot = shots.find(({ display_id: id }) => id === String(main.id)) ?? shots[0]
    const { width, height } = shot.thumbnail.getSize()
    const shown = Math.min(1920 / width, 1080 / height) * 2
    const [w, h] = [1920 / shown, 1080 / shown].map(Math.round)
    const at = (place, room, whole) =>
      Math.round(Math.min(whole - room, Math.max(0, place * whole - room / 2)))
    const cut = { x: at(middle.x, w, width), y: at(middle.y, h, height), width: w, height: h }
    return grey([
      ...shot.thumbnail.crop(cut).resize({ width: W, height: H, quality: 'best' }).toBitmap(),
    ])
  }
  const before = await program()
  press()
  await delay(1500)
  assert(await run(`!!document.querySelector('button[aria-pressed=true].switch')`))
  const left = alike(await program(), await part(mouse))
  console.log('Around the mouse, left', left.toFixed(3))
  mouse = { x: 1, y: 0.5 }
  await delay(2000)
  const right = alike(await program(), await part(mouse))
  const wrong = alike(await program(), await part({ x: 0, y: 0.5 }))
  console.log('Around the mouse, right', right.toFixed(3), 'and not the left', wrong.toFixed(3))
  press()
  await delay(1500)
  const back = alike(await program(), before)
  console.log('Back to the whole picture', back.toFixed(3))
  assert(globalShortcut.isRegistered(key))
  assert(left > 0.9 && right > 0.9, 'Viewers see another part')
  assert(wrong < right - 0.2, 'The picture did not follow the mouse')
  assert(back > 0.9, 'The picture did not go back')
  console.log('Closeup passed')
})
