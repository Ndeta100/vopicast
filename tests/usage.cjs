// Memory, processor use and frame timing at each stage of a session, with a very busy chat.
// Prints a table and fails if a limit is broken, so a change that adds bloat is noticed.
const assert = require('node:assert/strict')
const { app, BrowserWindow } = require('electron')
const { GAME, openGame, busyChat, showChat, share } = require('./stand-ins.cjs')
const helpers = require('./studio.cjs')('usage', 140000)
const { start, run, click, waitFor, delay } = helpers
const PART = Number(process.env.USAGE_SECONDS || 5) * 1000
const rows = []

async function stage(name) {
  // The engine keeps extra memory for a few seconds after each change, then gives it back.
  await delay(10000)
  app.getAppMetrics()
  await run('window.beats=[];0')
  await delay(PART)
  const row = { stage: name }
  // Without a screen the game is a page in this program. It is not part of Vopicast.
  const game = BrowserWindow.getAllWindows().find((win) => win.getTitle() === 'Stand-in picture')
  const skip = game?.webContents.getOSProcessId()
  for (const m of app.getAppMetrics()) {
    if (m.pid === skip) continue
    const type = { Browser: 'main', Tab: 'window', GPU: 'graphics' }[m.type] || 'other'
    row[type + ' MB'] = (row[type + ' MB'] || 0) + Math.round(m.memory.privateBytes / 1024)
    // Electron reports a share of all logical processors. 100 here is one of them.
    row[type + ' %'] = Math.round(
      (row[type + ' %'] || 0) + m.cpu.percentCPUUsage * require('node:os').cpus().length,
    )
  }
  row.total = Object.entries(row).reduce((n, [k, v]) => n + (k.endsWith('MB') ? v : 0), 0)
  const beats = await run('window.beats')
  const gaps = beats.slice(1).map((t, i) => t - beats[i])
  if (gaps.length) {
    gaps.sort((a, b) => a - b)
    row.fps = +(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(1)
    row.p99 = +gaps[Math.floor(gaps.length * 0.99)].toFixed(1)
    row.worst = +gaps.at(-1).toFixed(1)
  }
  rows.push(row)
  return row
}

start(async () => {
  // The picture comes from a separate program, so its own cost is not counted as Vopicast's.
  openGame()
  await run(`{
    const a=new AudioContext({sampleRate:48000}),o=a.createOscillator(),d=a.createMediaStreamDestination();o.connect(d);o.start()
    navigator.mediaDevices.getUserMedia=async()=>d.stream
    const encode=VideoEncoder.prototype.encode
    window.beats=[]
    VideoEncoder.prototype.encode=function(...args){window.beats.push(performance.now());return encode.apply(this,args)};0
  }`)
  await run(busyChat)
  if (process.env.USAGE_NO_CLIPS)
    await run(
      `[...document.querySelectorAll('label')].find(l=>/Keep the last moments/.test(l.innerText)).querySelector('input').click();0`,
    )
  // The game needs a moment to appear.
  await delay(3000)
  const idle = await stage('open, doing nothing')
  await run(
    `{const el=document.querySelector('[aria-label=Quality]');el.value='1080p60';el.dispatchEvent(new Event('change',{bubbles:true}));0}`,
  )
  await click('Mic · Off')
  await share(helpers, GAME)
  await stage('game window and mic on')
  await click('Record')
  await waitFor('Recording')
  await delay(1000)
  await stage('recording 1080p60')
  await showChat(helpers)
  await delay(1000)
  const chat = await stage('and 100 chat messages a second')
  if (process.env.USAGE_SHOT)
    require('node:fs').writeFileSync(
      process.env.USAGE_SHOT,
      (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG(),
    )
  BrowserWindow.getAllWindows()[0].minimize()
  await delay(1000)
  const hidden = await stage('and minimized')
  BrowserWindow.getAllWindows()[0].restore()
  await click('■ Stop recording')
  await waitFor('Preview')
  console.table(rows)
  if (process.env.USAGE_ONLY_PRINT) return
  assert(idle.total < 450, 'Too much memory while idle')
  // The last 30 seconds for a clip take about 100 MB of this, and never more.
  assert(hidden.total < 1150, 'Too much memory while recording')
  // Windows hands over pictures in step with the monitor, about 57 a second at 175 Hz. Repainting
  // a chat this busy makes a few of them late while the window is in view.
  assert(chat.fps > 52, 'Frames were lost: ' + chat.stage)
  assert(hidden.fps > 58, 'Frames were lost: ' + hidden.stage)
  for (const row of [chat, hidden]) assert(row.worst < 60, 'Uneven frames: ' + row.stage)
  console.log('Usage passed')
})
