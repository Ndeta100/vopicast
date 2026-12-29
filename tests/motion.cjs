// Opening, switching and closing the Go live window must be smooth, also while recording.
const assert = require('node:assert/strict')
const { BrowserWindow } = require('electron')
const { start, run, click, waitFor, delay } = require('./studio.cjs')('motion')
start(async () => {
  const win = BrowserWindow.getAllWindows()[0]
  // Windows draws a minimized window once a second, which says nothing about smoothness.
  let minimized = win.isMinimized()
  win.on('minimize', () => (minimized = true))
  await click('Record')
  await waitFor('Recording')
  await delay(1500)
  await run(
    `window.gaps=[];window.watching=true;{let last=performance.now();const f=(t)=>{gaps.push(t-last);last=t;watching&&requestAnimationFrame(f)};requestAnimationFrame(f)};0`,
  )
  for (let i = 0; i < 4; i++) {
    await click('Go live')
    for (const name of ['YouTube', 'Facebook', 'Twitch']) await click(name)
    await click('Cancel')
  }
  const gaps = (await run('watching=false;gaps')).slice(2).sort((a, b) => a - b)
  assert(!minimized, 'The test window was minimized. Leave it open and run this again.')
  const at = (part) => Math.round(gaps[Math.floor(gaps.length * part)] * 10) / 10
  const late = gaps.filter((gap) => gap > 34).length
  console.log(
    'Frames',
    gaps.length,
    'typical',
    at(0.5),
    'ms, 99%',
    at(0.99),
    'ms, worst',
    at(0.9999),
    'ms, late',
    late,
  )
  assert(at(0.99) < 34 && late <= 2, 'Animations stutter')
  await click('■ Stop recording')
  await waitFor('Preview')
  console.log('Motion passed')
})
