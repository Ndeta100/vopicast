// A window that viewers would see as black gets noticed, and one button shares the screen instead.
const assert = require('node:assert/strict')
const { BrowserWindow, screen } = require('electron')
const { start, run, click, delay } = require('./studio.cjs')('black')
const NAME = 'Vopicast hidden window'
const toast = () => run(`document.querySelector('.toast')?.innerText||''`)
const shared = () =>
  run(`document.querySelector('[aria-label^="Screen ·"]')?.getAttribute('aria-label')`)

start(async () => {
  await run(`{const ask=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
    window.kinds=[]
    navigator.mediaDevices.getDisplayMedia=async q=>{const s=await ask(q);window.kinds.push(s.getVideoTracks()[0].getSettings().displaySurface);return s}};0`)
  const win = new BrowserWindow({ width: 800, height: 450, title: NAME, frame: false })
  await win.loadURL('data:text/html,<title>' + NAME + '</title><body style="background:black">')
  await delay(1000)
  await click('Screen · Off')
  await delay(900)
  await click(NAME)
  await delay(3000)
  assert.equal(await toast(), '', 'Warned too early')
  for (let i = 0; i < 30 && !(await toast()).includes('black'); i++) await delay(200)
  console.log(await toast())
  await click('Share whole screen')
  await delay(2500)
  const kinds = await run('window.kinds')
  console.log('Shared', kinds.join(' then '), '·', await shared())
  if (screen.getAllDisplays().length === 1) assert.deepEqual(kinds, ['window', 'monitor'])
  assert.equal(await shared(), 'Screen · On')
  assert(!(await toast()).includes('black'))
  win.destroy()
  console.log('Black window passed')
})
