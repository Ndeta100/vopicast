// Several monitors, on a PC that has one. The others are made up, and no real screen is captured:
// the made-up ones lie where Windows has none, so its capture helper has to refuse them.
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const Module = require('node:module')
const electron = require('electron')
const { app, desktopCapturer } = electron
// Electron does not let anyone change its list of monitors, so Vopicast gets a stand-in.
const screen = Object.assign(new EventEmitter(), {
  getAllDisplays: () => all,
  getPrimaryDisplay: () => ({ ...left, workAreaSize: { width: 1440, height: 900 } }),
  getDisplayMatching: () => ({ workArea: left.bounds }),
  dipToScreenPoint: (point) => point,
})
const load = Module._load
const patched = Object.create(electron, { screen: { value: screen } })
Module._load = (name, ...rest) => (name === 'electron' ? patched : load(name, ...rest))
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const monitor = (id, x, width, height, scaleFactor = 1, label = '') => ({
  ...{ id, label, scaleFactor, size: { width, height } },
  bounds: { x, y: 90000, width, height },
})
const left = monitor(11, 90000, 2560, 1440, 1, 'DELL U2720')
const right = monitor(22, 92560, 1280, 800, 1.5)
let all = [left, right]
const { displayOf, placeOf, nameOf } = require('../desktop/capture/displays.cjs')
const shared = require('../desktop/capture/shared.cjs')
const { start, run, click, delay, waitFor } = require('./studio.cjs')('monitors', 60000)

let ask, studio
app.on('browser-window-created', (_, win) => {
  if (studio) return
  studio = win
  const { webContents } = win
  webContents.session.setDisplayMediaRequestHandler = (handler) => (ask = handler)
})
const source = (number, display_id) => ({
  id: `screen:${number}:0`,
  name: `Screen ${number}`,
  display_id,
})
desktopCapturer.getSources = async () => [
  { ...source(1, '11'), thumbnail: null },
  { ...source(2, '22'), thumbnail: null },
]
const unplug = (gone) => {
  all = all.filter((display) => display !== gone)
  screen.emit('display-removed', {}, gone)
}

start(async () => {
  const pixels = (point) => point
  assert.equal(nameOf(source(1, '11')), 'Main screen · DELL U2720 · 2560 × 1440')
  assert.equal(nameOf(source(2, '22')), 'Screen 2 · 1920 × 1200')
  assert.equal(nameOf(source(1, '11'), [left]), 'Screen 1', 'One monitor needs no more words')
  assert.deepEqual(placeOf(source(2, '22'), all, pixels), ['screen', '93200', '90400'])
  assert.equal(placeOf(source(3, '33'), all, pixels), null, 'Never another monitor')
  assert.equal(placeOf(source(3, ''), all, pixels), null, 'Nor a guess between two')
  assert.equal(displayOf(source(3, ''), [left]), left)
  assert.deepEqual(placeOf({ id: 'window:77:0' }, [], pixels), ['window', '77'])

  // The Windows program refuses a place without a monitor, instead of taking the nearest one.
  const helper = path.join(__dirname, '..', 'build', 'screen-helper.exe')
  const { stdout, status } = spawnSync(
    helper,
    ['screen', '99999', '99999', '30', String(process.pid)],
    { encoding: 'utf8', timeout: 8000, windowsHide: true },
  )
  assert.deepEqual([stdout.trim(), status], ['failed That screen is gone', 1])

  await run(`(()=>{navigator.mediaDevices.getDisplayMedia=async()=>{const c=document.createElement('canvas')
    c.width=1280;c.height=720;const x=c.getContext('2d');let n=0
    setInterval(()=>{x.fillStyle=n++%2?'#208040':'#2a8a4a';x.fillRect(0,0,1280,720)},33)
    window.asking=true;while(asking)await new Promise(r=>setTimeout(r,20));return c.captureStream(30)};return true})()`)
  const share = async (label) => {
    await click('Screen · Off')
    await click(label)
    // What Chromium does for the real call. The answer opens nothing here.
    const { mainFrame } = studio.webContents
    let answer
    ask({ frame: mainFrame, userGesture: true }, (found) => (answer = found))
    assert.equal(answer?.video?.name.slice(0, 6), 'Screen', 'Nothing was chosen')
    await run('window.asking=false')
    await delay(1500)
  }
  const on = () => run(`!!document.querySelector('[aria-label="Screen · On"]')`)
  await click('Screen · Off')
  const names = await run(
    `[...document.querySelectorAll('.picker .choices span')].map(s=>s.innerText)`,
  )
  assert.deepEqual(names, ['Main screen · DELL U2720 · 2560 × 1440', 'Screen 2 · 1920 × 1200'])
  await click('Cancel')
  console.log('Both monitors have a clear name')

  await share(names[1])
  assert(await on())
  assert.equal(shared.source.display_id, '22')
  assert(shared.picture)
  await click('Record')
  await waitFor('Recording')
  unplug(left)
  await delay(3600)
  assert(await on(), 'Another monitor going away changes nothing')
  all = [left, right]
  screen.emit('display-added', {}, left)
  unplug(right)
  all = [left, right]
  screen.emit('display-added', {}, right)
  await delay(3600)
  assert(await on(), 'A monitor that is back at once stays shared')
  unplug(right)
  assert.equal(shared.picture, null, 'The takeover has nothing to show')
  await delay(3600)
  assert(!(await on()), 'The unplugged monitor is no longer shared')
  assert(/Screen disconnected/.test(await run('document.body.innerText')))
  await waitFor('Recording')
  await click('■ Stop recording')
  console.log('Monitors passed')
})
