// The readiness check in the real window, with generated camera and microphone.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
const { start, run, click, delay, tmp } = require('./studio.cjs')('readiness', 100000)
const text = () => run("document.querySelector('.readiness').innerText")
start(async () => {
  // A quiet room, then a voice, and a camera with 30 pictures a second.
  await run(`{const a=new AudioContext({sampleRate:48000}),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination();g.gain.value=.0005;o.connect(g).connect(d);o.start();window.voice=g.gain
    const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d');setInterval(()=>{x.fillStyle='hsl('+performance.now()/9%360+' 60% 50%)';x.fillRect(0,0,1280,720)},33)
    navigator.mediaDevices.getUserMedia=async q=>q.video?c.captureStream():d.stream
    setInterval(()=>{voice.value=/Now say/.test(document.querySelector('.readiness')?.innerText)?.1:.0005},50);0}`)
  await click('Go live')
  await click('Check my setup first')
  await click('Start check')
  for (let i = 0; i < 300 && !/Best quality/.test(await text()); i++) await delay(250)
  const said = await text()
  console.log(said)
  for (const word of [
    'Best quality for this PC',
    'Video encoding',
    'Microphone',
    'Camera',
    'Memory',
    'Processor',
    'Recording space',
  ])
    assert(said.includes(word), word)
  assert(said.includes('Clear voice and a quiet room'))
  assert.match(said, /1280 × 720, (2[4-9]|3[0-3]) pictures a second/)
  // Nothing goes out by itself.
  assert(!said.includes('Your upload is'))
  const shot = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, 'readiness.png'), shot.toPNG())
  await click('Close')
  assert.equal(await run("document.querySelector('.readiness').open"), false)
  console.log(tmp)
  console.log('Readiness passed')
})
