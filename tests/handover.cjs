// The picture and timing after a takeover, compared with those of the studio. The window is not
// crashed but frozen, so this also shows that a frozen window is noticed.
// HANDOVER_CARD=second moves everything to the second graphics card first, as on a laptop whose
// usual card cannot encode video.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
const { spawn, execFileSync } = require('node:child_process')
const NAME = 'Handover card'
if (process.env.HANDOVER_CARD_WINDOW) {
  app.setPath('userData', path.join(app.getPath('temp'), 'vopicast-handover-card'))
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      ...{ width: 1280, height: 720, frame: false, focusable: false, useContentSize: true },
      webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
    })
    // Colour fields in the middle, and a stripe below that flashes together with a beep.
    win.loadURL(
      'data:text/html,' +
        encodeURIComponent(`<title>${NAME}</title><style>body{margin:0;height:100vh;display:grid;grid:4fr 1fr/repeat(4,1fr)}p{margin:0}</style>
        <p style="background:#c03030"></p><p style="background:#30a040"></p><p style="background:#3050c0"></p><p style="background:#e0b020"></p><p id=f style="grid-column:1/5;background:#000"></p><script>
        const c=new AudioContext(),o=c.createOscillator(),g=c.createGain();o.frequency.value=1000;g.gain.value=0;o.connect(g).connect(c.destination);o.start();let was
        const draw=()=>{const on=performance.now()%1000<200;if(on!==was){f.style.background=on?'#fff':'#000';g.gain.value=on?.05:0;was=on}requestAnimationFrame(draw)};draw()</script>`),
    )
  })
  setInterval(() => {
    try {
      process.kill(+process.env.HANDOVER_CARD_WINDOW, 0)
    } catch {
      app.exit()
    }
  }, 1000)
  return
}
const graphics = require('../desktop/graphics.cjs')
const second = process.env.HANDOVER_CARD === 'second'
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
if (second) {
  // As if the first card had failed its test.
  const program = path.join(__dirname, '..', 'build', 'broadcaster.exe')
  const cards = graphics.parseCards(execFileSync(program, ['--cards'], { encoding: 'utf8' }))
  if (cards.length < 2) {
    console.log('Skipped: only one graphics card')
    app.exit(0)
  }
  const { mkdtempSync } = fs
  fs.mkdtempSync = (...args) => {
    const folder = mkdtempSync(...args)
    fs.writeFileSync(
      path.join(folder, 'graphics.json'),
      JSON.stringify({
        signature: JSON.stringify(cards.map(({ name, driver, index }) => [index, name, driver])),
        probes: [null, { height: 1080, fps: 60, speed: 100, encoder: 'Test' }],
      }),
    )
    return folder
  }
}
const studio = require('./studio.cjs')('handover', 100000)
const { start, run, click, waitFor, delay, receive, goLive, decode, tmp } = studio
const { share } = require('./stand-ins.cjs')

start(async () => {
  console.log(tmp)
  const card = await run(
    `{const g=new OffscreenCanvas(9,9).getContext('webgl2');g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}`,
  )
  console.log('Card', card, graphics.current())
  if (second) assert.notEqual(graphics.current(), '')
  const shown = spawn(process.execPath, [__filename], {
    env: { ...process.env, HANDOVER_CARD_WINDOW: String(process.pid) },
    stdio: 'ignore',
  })
  process.once('exit', () => shown.kill())
  await delay(2500)
  await share(studio, NAME)
  await delay(1000)
  await click('Camera · Off')
  await delay(1000)
  const address = 'rtmp://127.0.0.1:19527/live'
  receive(address + '/test', 'live.flv')
  await delay(700)
  await goLive(address)
  await waitFor('Sending')
  await delay(9000)
  run('for(;;){}').catch(() => {}) // Never answers again
  await delay(17000)
  assert.match(await run("document.querySelector('.standby').innerText"), /You are still live/)
  await click('End broadcast')
  await delay(2500)

  const file = path.join(tmp, 'live.flv')
  const W = 64,
    H = 36
  const raw = await decode(
    file,
    ...['-vf', `fps=4,scale=${W}:${H}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo'],
  )
  const picture = (n) => raw.subarray(n * W * H * 3, (n + 1) * W * H * 3)
  const count = raw.length / (W * H * 3)
  const studioShot = picture(16)
  const later = picture(count - 8)
  let off = 0
  // Every field, without the flashing stripe and without the camera, which is a stand-in here.
  for (let y = 0; y < 26; y++)
    for (let x = 0; x < W; x++) {
      if (x < 14 && y < 14) continue
      const i = (y * W + x) * 3
      const far = Math.max(...[0, 1, 2].map((k) => Math.abs(studioShot[i + k] - later[i + k])))
      if (far > 12) off++
    }
  console.log('Quarter seconds', count, 'Fields that differ', off, 'of', 26 * W - 196)
  assert(off < 20, 'The scene changed')

  // When the stripe turns white, and when the beep starts.
  const luma = await decode(
    file,
    ...[
      '-vf',
      'crop=iw/2:ih/16:iw/4:ih*15/16,scale=1:1:flags=area',
      '-pix_fmt',
      'gray',
      '-fps_mode',
      'cfr',
      '-r',
      '60',
      '-f',
      'rawvideo',
    ],
  )
  const pcm = await decode(file, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le')
  const sound = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length))
  const offsets = []
  for (let i = 1; i < luma.length; i++) {
    if (!(luma[i] > 128 && luma[i - 1] <= 128)) continue
    const at = i / 60
    let begins = -1
    for (let s = Math.round((at - 0.25) * 48000); s < (at + 0.25) * 48000; s++)
      if (Math.abs(sound[s]) > 0.002) {
        begins = s / 48000
        break
      }
    if (begins >= 0) offsets.push([Math.round(at), Math.round((begins - at) * 1000)])
  }
  console.log('Sound after picture, ms', offsets.map(([at, ms]) => at + 's:' + ms).join(' '))
  const late = offsets.slice(-6).map(([, ms]) => ms)
  assert(
    late.length === 6 && late.every((ms) => Math.abs(ms) < 90),
    'Sound and picture drift apart',
  )
  const log = fs.readFileSync(path.join(tmp, 'problems.log'), 'utf8')
  console.log(
    log
      .split('\n')
      .filter((line) => /Broadcaster|froze|Graphics/.test(line))
      .join('\n'),
  )
  assert(log.includes('The window froze'))
  console.log('Handover passed')
})
