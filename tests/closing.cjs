// When a full-screen game closes while the whole screen is live, viewers must not see the desktop.
// Fills the main screen for about twelve seconds.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { app, BrowserWindow, desktopCapturer } = require('electron')
if (process.env.FULL_GAME) {
  app.setPath('userData', path.join(app.getPath('temp'), 'vopicast-full-game'))
  app.whenReady().then(() => {
    const game = new BrowserWindow({ fullscreen: true, frame: false, backgroundColor: '#205030' })
    game.loadURL('data:text/html,<title>Full game</title><body style="background:%23205030">')
    game.setAlwaysOnTop(true)
    game.focus()
    setTimeout(() => app.exit(), 25000)
  })
  return
}
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
const studio = require('./studio.cjs')('closing')
const { start, run, click, waitFor, delay, receive, goLive, tmp } = studio
const chosen = () => run("document.querySelector('.scenes [aria-pressed=true]')?.dataset.scene")
const shot = async (name) => {
  const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}
start(async () => {
  console.log(tmp)
  await run(`{const share=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getDisplayMedia=async(q)=>{const s=await share(q);window.heard=s.getAudioTracks()[0]?.getSettings();return s};0}`)
  await click('Camera · Off')
  await click('Screen · Off')
  await delay(500)
  const [display] = await desktopCapturer.getSources({ types: ['screen'] })
  await click(display.name)
  await delay(2500)
  // Everything, not only the game, comes through the browser, so that is where it could go wrong.
  await click('Everything')
  await delay(1500)
  // Game sound has to stay stereo and untouched, not cleaned up like a phone call.
  const heard = await run('window.heard')
  assert.equal(heard.channelCount, 2)
  assert(!heard.noiseSuppression && !heard.autoGainControl && !heard.echoCancellation)
  await click('Go live')
  const checks = () => run("document.querySelector('.checks').innerText")
  assert((await checks()).includes('viewers see your desktop'), await checks())
  await shot('1-check')
  await click('Cancel')
  receive('rtmp://127.0.0.1:19481/live/test', 'closing.flv')
  await delay(700)
  await goLive('rtmp://127.0.0.1:19481/live')
  await waitFor('Sending')
  const game = spawn(process.execPath, [__filename], {
    env: { ...process.env, FULL_GAME: '1' },
    stdio: 'ignore',
  })
  process.once('exit', () => game.kill())
  await delay(13000)
  assert.equal(await chosen(), 'mix')
  game.kill()
  for (let i = 0; i < 30 && (await chosen()) !== 'break'; i++) await delay(200)
  await delay(500)
  await shot('2-closed')
  assert.equal(await chosen(), 'break', 'The desktop stayed on air')
  await click('Go back')
  assert.equal(await chosen(), 'mix')
  console.log('Closing passed')
})
