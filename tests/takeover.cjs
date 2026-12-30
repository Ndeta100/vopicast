// Breaks the window while live and recording, with a real window shared and a real program playing a
// tone. The broadcaster has to go on with that picture and that sound, and hand back afterwards.
// Uses generated camera and microphone devices, so nothing private is recorded.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')
const NAME = 'Takeover game'
if (process.env.TAKEOVER_GAME) {
  app.setPath('userData', path.join(app.getPath('temp'), 'vopicast-takeover-game'))
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      ...{ width: 960, height: 540, frame: false, focusable: false },
      webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
    })
    win.loadURL(
      'data:text/html,' +
        encodeURIComponent(`<title>${NAME}</title><body style="margin:0;background:#10c040"><script>
        const c=new AudioContext(),o=c.createOscillator(),g=c.createGain();o.frequency.value=1000;g.gain.value=.01
        o.connect(g).connect(c.destination);o.start()
        const b=document.body.style;let n=0;setInterval(()=>b.background=n++%2?'#10c040':'#12c442',16)</script>`),
    )
  })
  setInterval(() => {
    try {
      process.kill(+process.env.TAKEOVER_GAME, 0)
    } catch {
      app.exit()
    }
  }, 1000)
  return
}
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
const studio = require('./studio.cjs')('takeover', 110000)
const { start, run, click, waitFor, delay, receive, goLive, decode, tmp } = studio
const share = require('./stand-ins.cjs').share

start(async () => {
  console.log(tmp)
  const game = spawn(process.execPath, [__filename], {
    env: { ...process.env, TAKEOVER_GAME: String(process.pid) },
    stdio: 'ignore',
  })
  process.once('exit', () => game.kill())
  await delay(2500)
  await share(studio, NAME)
  await delay(1500)
  const address = 'rtmp://127.0.0.1:19526/live'
  receive(address + '/test', 'live.flv')
  await delay(700)
  await click('Record')
  await waitFor('Recording')
  await goLive(address)
  await waitFor('Sending')
  await delay(5000)
  assert.match(await run("document.querySelector('footer small').title"), /Protected/)
  const contents = BrowserWindow.getAllWindows()[0].webContents
  contents.forcefullyCrashRenderer()
  const broke = Date.now()
  await delay(9000)
  assert.match(await run("document.querySelector('.standby').innerText"), /You are still live/)
  await BrowserWindow.getAllWindows()[0]
    .webContents.capturePage()
    .then((shot) => fs.writeFileSync(path.join(tmp, 'banner.png'), shot.toPNG()))
    .catch(() => console.log('No picture of the banner'))
  // A second crash while the broadcaster is on air changes nothing for viewers.
  if (process.env.TAKEOVER_TWICE) {
    contents.forcefullyCrashRenderer()
    await delay(6000)
    assert.match(await run("document.querySelector('.standby').innerText"), /You are still live/)
  }
  const away = (Date.now() - broke) / 1000
  await click('Resume broadcast')
  await waitFor('Sending')
  await delay(3000)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(2500)

  const file = path.join(tmp, 'live.flv')
  // One pixel for each picture: the green of the shared window has to stay in every one.
  const raw = await decode(
    file,
    ...['-vf', 'crop=iw/4:ih/4,scale=1:1:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo'],
  )
  const greens = []
  for (let i = 0; i < raw.length; i += 3)
    greens.push(raw[i + 1] > 140 && raw[i] < 80 && raw[i + 2] < 120)
  const first = greens.indexOf(true)
  const last = greens.lastIndexOf(true)
  const dark = greens.slice(first, last).filter((on) => !on).length
  console.log('Pictures with the window', last - first, 'and without it', dark)
  assert.equal(dark, 0, 'Viewers lost the picture')
  assert(last - first > (4 + away - 2) * 30, 'The picture did not go on after the crash')
  const pcm = await decode(file, '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le')
  const sound = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length))
  // How strong the 1000 Hz tone is in each half second.
  const tones = []
  for (let at = 0; at + 4000 <= sound.length; at += 4000) {
    let a = 0,
      b = 0
    for (let i = 0; i < 4000; i++) {
      a += sound[at + i] * Math.cos((2 * Math.PI * i) / 8)
      b += sound[at + i] * Math.sin((2 * Math.PI * i) / 8)
    }
    tones.push(Math.hypot(a, b) / 2000)
  }
  console.log('Tone by half second', tones.map((v) => (v * 1000).toFixed(1)).join(' '))
  assert(
    tones.slice(2, 8).some((v) => v > 0.001),
    'No game tone before the crash. Check the Windows playback endpoint and app capture.',
  )
  const heard = tones.slice(2, Math.floor(last / 15) - 1)
  assert(heard.filter((v) => v > 0.001).length >= heard.length - 3, 'Viewers lost the sound')

  const recordings = fs.readdirSync(path.join(tmp, 'Vopicast'))
  assert.equal(recordings.length, 1, 'The recording did not go on')
  for (const one of [path.join(tmp, 'sample.mp4'), path.join(tmp, 'Vopicast', recordings[0])]) {
    const frames = await decode(one, '-map', '0:v', '-f', 'framemd5')
    const count = frames.toString().split('\n').length
    console.log(path.basename(one), count, 'pictures')
    assert(count > 100, 'A recording is too short')
    // Right pictures at wrong times play as a jump and a standstill.
    const packets = (await decode(one, '-map', '0:v', '-c', 'copy', '-f', 'framecrc')).toString()
    const [, over] = packets.match(/#tb 0: 1\/(\d+)/)
    const times = [...packets.matchAll(/^0,\s*-?\d+,\s*(-?\d+)/gm)].map(([, at]) => at / over)
    const gap = Math.max(...times.slice(1).map((at, i) => at - times[i]))
    console.log('Longest wait between two pictures', gap.toFixed(3), 's')
    assert(gap < 0.5, 'The recording stands still')
  }
  console.log(
    fs
      .readFileSync(path.join(tmp, 'problems.log'), 'utf8')
      .split('\n')
      .filter((line) => /Broadcaster|froze/.test(line))
      .join('\n'),
  )
  console.log('Takeover passed')
})
