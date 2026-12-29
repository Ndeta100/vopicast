// A Bluetooth headset drops out while recording and returns in its lower quality call mode.
// The mic must come back by itself, in sync, and a different mic must never be used instead.
const assert = require('node:assert/strict')
const path = require('node:path')
const { start, run, click, waitFor, delay, decode, tmp } = require('./studio.cjs')('headset')
const micOn = () =>
  run("[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Mic · On')")
start(async () => {
  await run(`{
    const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d')
    let on=false,gate=()=>{}
    setInterval(()=>{const now=performance.now()%1000<200
      x.fillStyle=now?'#fff':'#000';x.fillRect(0,0,640,360)
      if(now!==on){on=now;gate(on)}},8)
    const mic=rate=>{
      const a=new AudioContext({sampleRate:rate}),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination()
      o.frequency.value=1000;g.gain.value=0;o.connect(g).connect(d);o.start()
      gate=v=>g.gain.setValueAtTime(v?.5:0,a.currentTime)
      const t=d.stream.getAudioTracks()[0]
      t.getSettings=()=>({deviceId:'default',groupId:'headset-group'})
      window.headset=t
      return d.stream
    }
    const headset={kind:'audioinput',deviceId:'headset',groupId:'headset-group',label:'Headset'}
    const other={kind:'audioinput',deviceId:'other',groupId:'other-group',label:'Laptop mic'}
    window.known=[headset,other];window.opened=[];window.rate=48000;window.refuse=0
    navigator.mediaDevices.enumerateDevices=async()=>window.known
    navigator.mediaDevices.getUserMedia=async q=>{
      if(q.video)return c.captureStream(60)
      window.opened.push(q.audio.deviceId?.exact||'default')
      if(window.refuse-->0)throw new DOMException('busy','NotReadableError')
      return mic(window.rate)}
    window.drop=()=>{window.known=[other];window.headset.stop();window.headset.dispatchEvent(new Event('ended'))}
    window.back=()=>{window.known=[headset,other];window.rate=16000;window.refuse=1};0
  }`)
  await click('Camera · Off')
  await click('Mic · Off')
  await click('Record')
  await waitFor('Recording')
  await delay(4000)
  await run('drop();0')
  await delay(3000)
  assert(!(await micOn()), 'The mic should be off while the headset is away')
  assert.deepEqual(await run('opened'), ['default'], 'Another mic was opened')
  await run('back();0')
  for (let i = 0; i < 40 && !(await micOn()); i++) await delay(200)
  assert(await micOn(), 'The headset did not come back')
  assert.deepEqual(await run('opened'), ['default', 'headset', 'headset'])
  await delay(10000)
  await click('■ Stop recording')
  await waitFor('Preview')

  // Nothing is going out now, so a returning headset must stay off.
  await run('drop();0')
  await delay(500)
  await run('back();0')
  await delay(2500)
  assert(!(await micOn()), 'The mic turned on while nothing was being sent')

  const file = path.join(tmp, 'sample.mp4')
  const luma = await decode(file, '-vf', 'fps=120,scale=1:1', '-pix_fmt', 'gray', '-f', 'rawvideo')
  const sound = ['-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '48000', '-f', 's16le']
  const pcm = await decode(file, ...sound)
  const flashes = [],
    tones = []
  for (let i = 1; i < luma.length; i++)
    if (luma[i] > 128 && luma[i - 1] <= 128) flashes.push((i / 120) * 1000)
  let quiet = 0
  for (let i = 0; i < pcm.length >> 1; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) > 1500) {
      if (quiet > 9600) tones.push(i / 48)
      quiet = 0
    } else quiet++
  }
  const last = flashes.at(-1)
  const offsets = flashes
    .filter((f) => f > last - 8000)
    .map((f) => tones.map((t) => t - f).sort((a, b) => Math.abs(a) - Math.abs(b))[0])
    .filter((n) => Math.abs(n) < 450)
    .sort((a, b) => a - b)
  console.log('After reconnecting, sound after picture, ms', offsets.map(Math.round).join(' '))
  assert(offsets.length >= 6, 'Too little sound after reconnecting')
  const median = offsets[offsets.length >> 1]
  assert(median > -40 && median < 60, 'Out of sync by ' + median)
})
