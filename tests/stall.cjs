// A busy PC can hold up the window for a moment while live. Sound must stay with the picture, both
// after a short stop, where nothing may be lost, and after a long one, where some of it is.
const assert = require('node:assert/strict')
const path = require('node:path')
const { spawn } = require('node:child_process')
const helpers = require('./studio.cjs')('stall', 100000)
const { start, run, click, waitFor, delay, receive, goLive, tmp } = helpers
const ADDRESS = 'rtmp://127.0.0.1:19497/live'

const read = (file, ...flags) =>
  new Promise((resolve) => {
    const child = spawn(require('ffmpeg-static'), ['-v', 'error', '-i', file, ...flags, '-'], {
      windowsHide: true,
    })
    const out = []
    child.stdout.on('data', (d) => out.push(d))
    child.once('close', () => resolve(Buffer.concat(out)))
  })
// The time and the distance between sound and picture, for every flash in the file.
async function offsets(file) {
  const [light, sound] = await Promise.all([
    read(file, '-vf', 'fps=120,scale=1:1:flags=area', '-pix_fmt', 'gray', '-f', 'rawvideo'),
    read(file, '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '48000', '-f', 's16le'),
  ])
  const flashes = []
  for (let i = 1; i < light.length; i++)
    if (light[i] > 128 && light[i - 1] <= 128) flashes.push((i * 1000) / 120)
  const tones = []
  let quiet = 0
  for (let i = 0; i < sound.length >> 1; i++) {
    if (Math.abs(sound.readInt16LE(i * 2)) < 1500) quiet++
    else {
      if (quiet > 9600) tones.push(i / 48)
      quiet = 0
    }
  }
  return flashes.map((at) => ({
    at: at / 1000,
    gap: tones.map((t) => t - at).sort((a, b) => Math.abs(a) - Math.abs(b))[0],
  }))
}

start(async () => {
  await run(`{
    const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d')
    const a=new AudioContext({sampleRate:48000}),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination()
    o.frequency.value=1000;g.gain.value=0;o.connect(g).connect(d);o.start()
    let was=false
    setInterval(()=>{const on=performance.now()%1000<200
      x.fillStyle=on?'#fff':'#000';x.fillRect(0,0,1280,720)
      if(on!==was){g.gain.setValueAtTime(on?.5:0,a.currentTime);was=on}},16)
    navigator.mediaDevices.getUserMedia=async q=>q.video?c.captureStream():d.stream
    0
  }`)
  await click('Camera · Off')
  await click('Mic · Off')
  await click('Just chatting')
  receive(ADDRESS + '/test', 'stream.flv')
  await goLive(ADDRESS)
  await waitFor('Sending')
  await click('Record')
  await waitFor('Sending + recording')
  const hold = (ms) => run(`{const end=performance.now()+${ms};while(performance.now()<end);0}`)
  await delay(8000)
  await hold(350)
  await delay(12000)
  await hold(1800)
  await delay(14000)
  await click('■ Stop recording')
  await waitFor('Sending')
  await click('■ End stream')
  await waitFor('Preview')
  await delay(1500)

  for (const file of ['sample.mp4', 'stream.flv']) {
    const list = await offsets(path.join(tmp, file))
    console.log(file, list.map(({ at, gap }) => `${at.toFixed(1)}:${Math.round(gap)}`).join(' '))
    assert(list.length > 28, 'Too few flashes: ' + list.length)
    // The first flash has no tone yet, and a long stop takes a moment to settle.
    const wrong = list.filter(({ gap }) => Math.abs(gap) > 60)
    console.log(file, 'flashes out of step:', wrong.length)
    assert(wrong.length <= 4, 'Sound stayed out of step after a stop')
  }
})
