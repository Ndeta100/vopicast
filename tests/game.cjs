const { app, BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'vopicast-game-'))
console.log(tmp)
app.setPath('userData', tmp)
app.setPath('videos', tmp)
require('../desktop/main.cjs')
const delay = (n) => new Promise((resolve) => setTimeout(resolve, n))
let receiver
// CPU seconds used by the studio (without the game window) and its FFmpeg processes.
function cpuSeconds(game) {
  const skip = [game.webContents.getOSProcessId(), receiver.pid]
  const ids = app
    .getAppMetrics()
    .map((m) => [m.type, m.pid])
    .filter(([, pid]) => !skip.includes(pid))
  const script =
    'Get-CimInstance Win32_Process -Filter "ParentProcessId=' +
    process.pid +
    ' or ProcessId=' +
    process.pid +
    '\" | ForEach-Object { "$($_.ProcessId) $($_.Name) $(($_.KernelModeTime + $_.UserModeTime) / 1e7)" }'
  const list = require('node:child_process')
    .execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { windowsHide: true })
    .toString()
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(' '))
  const total = {}
  for (const [pid, name, seconds] of list) {
    if (skip.includes(+pid)) continue
    const type = name.startsWith('ffmpeg') ? 'FFmpeg' : ids.find(([, id]) => id === +pid)?.[0]
    if (type) total[type] = (total[type] || 0) + Number(seconds.replace(',', '.'))
  }
  return total
}
async function gameTest() {
  await app.whenReady()
  await delay(1900)
  const studio = BrowserWindow.getAllWindows()[0]
  const run = (script) => studio.webContents.executeJavaScript(script, true)
  const click = async (name) => {
    const ok = await run(
      `(()=>{const b=[...document.querySelectorAll('button')].find(b=>!b.disabled&&(b.getAttribute('aria-label')||b.innerText.trim())===${JSON.stringify(name)});b?.click();return !!b})()`,
    )
    if (!ok) throw Error('Control unavailable ' + name)
    await delay(850)
  }
  const game = new BrowserWindow({
    width: 1920,
    height: 1080,
    frame: false,
    resizable: false,
    useContentSize: true,
    alwaysOnTop: true,
    webPreferences: { backgroundThrottling: false },
  })
  await game.loadFile(path.join(__dirname, 'game.html'))
  const frames = () => game.webContents.executeJavaScript('window.rendered')
  await run(`(()=>{
   const el=document.querySelector('[aria-label=Quality]')
   el.value='1080p60';el.dispatchEvent(new Event('change',{bubbles:true}))
   // This test must never access the operator's physical devices or desktop audio.
   const cam=document.createElement('canvas')
   cam.width=640;cam.height=360
   const c=cam.getContext('2d')
   const a=new AudioContext({sampleRate:48000})
   const tone=hz=>{
     const src=a.createOscillator(),gain=a.createGain(),sink=a.createMediaStreamDestination()
     src.frequency.value=hz;gain.gain.value=.18;src.connect(gain).connect(sink);src.start()
     return {sink,gain}
   }
   const voice=tone(660),music=tone(330)
   setInterval(()=>{
     c.fillStyle='#ffae2c';c.fillRect(0,0,640,360)
     c.fillStyle='#003344';c.fillRect(280+Math.sin(performance.now()/400)*60,100,80,160)
     voice.gain.gain.value=performance.now()%4000<2000?.18:0
   },33)
   const dev=navigator.mediaDevices
   dev.getUserMedia=async constraints=>constraints.video?cam.captureStream(30):voice.sink.stream
   const share=dev.getDisplayMedia.bind(dev)
   dev.getDisplayMedia=async constraints=>{
     const stream=await share({...constraints,audio:false})
     window.captureSettings=stream.getVideoTracks()[0].getSettings()
     stream.addTrack(music.sink.stream.getAudioTracks()[0])
     return stream
   }
 })()`)
  await click('Screen · Off')
  await click('Vopicast GPU motion test')
  await delay(1500)
  await click('Camera · Off')
  await click('Mic · Off')
  await click('Frame')
  await run(
    `const z=document.querySelector('#zoom');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(z,'1.5');z.dispatchEvent(new Event('input',{bubbles:true}))`,
  )
  await click('Settings')
  await run(
    `[...document.querySelectorAll('label')].find(l=>l.innerText.includes('Lower game audio')).querySelector('input').click()`,
  )
  await click('Done')
  if (
    !(await run(
      "document.querySelector('.cameraZoom:has(#zoom) button').innerText.includes('1.5')",
    ))
  )
    throw Error('Zoom did not update')
  receiver = spawn(
    require('ffmpeg-static'),
    [
      '-loglevel',
      'error',
      '-listen',
      '1',
      '-i',
      'rtmp://127.0.0.1:19477/live/test',
      '-c',
      'copy',
      path.join(tmp, 'game.flv'),
    ],
    { windowsHide: true },
  )
  await click('Go live')
  await click('Other')
  await run(
    `let el=document.querySelector('input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'rtmp://127.0.0.1:19477/live');el.dispatchEvent(new Event('input',{bubbles:true}));{const k=document.querySelector('[name=secret]');if(k)k.value='test'}`,
  )
  await run(
    `{const keep=[...document.querySelectorAll('dialog[open] label')].find(l=>l.innerText.includes('save a recording')).querySelector('input');if(keep.checked!==${process.env.GAME_KEEP_COPY === '1'})keep.click()}`,
  )
  await click('Start stream')
  await delay(6000)
  const initial = await frames()
  const before = cpuSeconds(game)
  const from = Date.now()
  await delay(Number(process.env.GAME_TEST_MS) || 18000)
  const gameFps = (((await frames()) - initial) * 1000) / (Date.now() - from)
  const span = (Date.now() - from) / 1000
  const after = cpuSeconds(game)
  // 100 means one full processor core. The GPU process also draws the game.
  const cores = Object.entries(after).map(([k, v]) => [
    k,
    Math.round(((v - (before[k] || 0)) / span) * 100),
  ])
  console.log('CPU percent of one core', JSON.stringify(Object.fromEntries(cores)))
  console.log(
    'Requested capture',
    await run('window.captureSettings.frameRate'),
    'H264 available',
    await run("MediaRecorder.isTypeSupported('video/webm;codecs=h264,opus')"),
  )
  console.log({ gameFps }, await run('document.querySelector("footer").innerText'))
  if (
    !gameFps ||
    !(await run("document.querySelector('header .state').dataset.state.includes('Sending')"))
  )
    throw Error('Game or stream stopped')
  await click('■ End stream')
  await delay(2500)
  if (fs.statSync(path.join(tmp, 'game.flv')).size < 10000) throw Error('No stream')
}
function finish(code) {
  receiver?.kill()
  app.exit(code)
}
setTimeout(() => finish(2), 65000 + (Number(process.env.GAME_TEST_MS) || 0))
gameTest()
  .then(() => finish(0))
  .catch((e) => {
    console.error(e)
    finish(1)
  })
