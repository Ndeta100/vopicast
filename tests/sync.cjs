// A white flash and a tone start together. Measure how far apart they are in the recording.
const assert = require('node:assert/strict')
const path = require('node:path')
const { start, run, click, waitFor, delay, decode, tmp } = require('./studio.cjs')('sync')
start(async () => {
  await run(`{
    const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d')
    const a=new AudioContext({sampleRate:48000}),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination()
    o.frequency.value=1000;g.gain.value=0;o.connect(g).connect(d);o.start()
    let was=false
    const draw=()=>{const on=performance.now()%1000<200
      x.fillStyle=on?'#fff':'#000';x.fillRect(0,0,640,360)
      if(on!==was){g.gain.setValueAtTime(on?.5:0,a.currentTime);was=on}}
    setInterval(draw,8)
    navigator.mediaDevices.getUserMedia=async q=>q.video?c.captureStream(60):d.stream;0
  }`)
  await click('Camera · Off')
  await click('Mic · Off')
  await click('Record')
  await waitFor('Recording')
  await delay(14000)
  await click('■ Stop recording')
  await waitFor('Preview')
  const file = path.join(tmp, 'sample.mp4')
  const luma = await decode(file, '-vf', 'fps=120,scale=1:1', '-pix_fmt', 'gray', '-f', 'rawvideo')
  const pcm = await decode(
    file,
    '-af',
    'aresample=async=1:first_pts=0',
    '-ac',
    '1',
    '-ar',
    '48000',
    '-f',
    's16le',
  )
  const flashes = [],
    tones = []
  for (let i = 1; i < luma.length; i++)
    if (luma[i] > 128 && luma[i - 1] <= 128) flashes.push((i / 120) * 1000)
  let quiet = 0
  for (let i = 0; i < pcm.length / 2; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) > 1500) {
      if (quiet > 9600) tones.push(i / 48)
      quiet = 0
    } else quiet++
  }
  const offsets = flashes
    .map((f) => tones.map((t) => t - f).sort((a, b) => Math.abs(a) - Math.abs(b))[0])
    .filter((n) => Math.abs(n) < 450)
    .sort((a, b) => a - b)
  console.log('Sound after picture, ms', offsets.map(Math.round).join(' '))
  assert(offsets.length >= 10, 'Too few flashes')
  const median = offsets[offsets.length >> 1]
  // Broadcast guidance (EBU R37) allows sound 40 ms early to 60 ms late.
  assert(median > -40 && median < 60, 'Out of sync by ' + median)
})
