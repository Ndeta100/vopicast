// Shares one of two programs that both make a very soft sound, and checks that viewers only hear
// that one, that the other choice brings back everything, and that quiet music lands beside it.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')

const tone = (pitch) => `<title>Tone ${pitch}</title><body style="background:#246"><script>
  const c=new AudioContext(),o=c.createOscillator(),g=c.createGain();o.frequency.value=${pitch};g.gain.value=.004
  o.connect(g).connect(c.destination);o.start();const b=document.body.style;setInterval(()=>b.background=b.background=='green'?'teal':'green',40)</script>`
if (process.env.TONE) {
  app.setPath('userData', path.join(app.getPath('temp'), 'vopicast-tone-' + process.env.TONE))
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      width: 640,
      height: 360,
      webPreferences: { backgroundThrottling: false },
    })
    win.loadURL('data:text/html,' + encodeURIComponent(tone(process.env.TONE)))
  })
  setTimeout(() => app.exit(), 70000)
  return
}
const { start, run, click, delay, tmp, waitFor, decode } = require('./studio.cjs')(
  'game-sound',
  65000,
)
const { share, shareWithoutScreen } = require('./stand-ins.cjs')
shareWithoutScreen()
const RATE = 48000
const strength = (samples, pitch) => {
  let a = 0,
    b = 0
  for (let i = 0; i < samples.length; i++) {
    a += samples[i] * Math.cos((2 * Math.PI * pitch * i) / RATE)
    b += samples[i] * Math.sin((2 * Math.PI * pitch * i) / RATE)
  }
  return (2 * Math.hypot(a, b)) / samples.length
}
start(async () => {
  for (const pitch of ['1000', '3000']) {
    const other = spawn(process.execPath, [__filename], {
      env: { ...process.env, TONE: pitch },
      stdio: 'ignore',
    })
    process.once('exit', () => other.kill())
  }
  await delay(3000)
  await share({ run, click, delay }, 'Tone 1000')
  await delay(2500)
  fs.writeFileSync(
    path.join(tmp, 'studio.png'),
    (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG(),
  )
  const file = path.join(tmp, 'sample.mp4')
  async function record() {
    fs.rmSync(file, { force: true })
    await click('Record')
    await waitFor('Recording')
    await delay(5000)
    await click('■ Stop recording')
    await waitFor('Preview')
    const raw = await decode(file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le')
    const all = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2)
    const samples = all.slice(RATE, RATE * 4)
    // A gap would show as a stretch of exact silence.
    let gap = 0,
      longest = 0
    for (const value of samples)
      longest = Math.max(longest, (gap = Math.abs(value) < 1e-5 ? gap + 1 : 0))
    return { shared: strength(samples, 1000), other: strength(samples, 3000), longest }
  }
  const alone = await record()
  console.log('Only the app', alone)
  assert(alone.shared > 0.001, 'The shared program is heard')
  assert(alone.other < alone.shared / 100, 'Nothing else is heard')
  assert(alone.longest < RATE / 100, 'The sound has no gaps')
  await click('Everything')
  await delay(2000)
  const all = await record()
  console.log('Everything', all)
  assert(all.shared > 0.0005 && all.other > 0.0005, 'Both programs are heard')
  await click('Only the game')
  await delay(2000)
  const again = await record()
  console.log('Only the app again', again)
  assert(again.shared > 0.001 && again.other < again.shared / 100)
  console.log(tmp)
  console.log('Game sound passed')
})
