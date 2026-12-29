// Quiet music in every scene: heard under a game, lower while someone talks, back afterwards, and
// the next song starts by itself. Nothing is played through this PC's speakers.
const assert = require('node:assert/strict')
const path = require('node:path')
const { BrowserWindow } = require('electron')
const { start, run, click, delay, tmp, waitFor, decode } = require('./studio.cjs')('music', 60000)
const RATE = 48000
const strength = (samples, from, to, pitch) => {
  let a = 0,
    b = 0
  const [first, last] = [Math.round(from * RATE), Math.round(to * RATE)]
  for (let i = first; i < last; i++) {
    a += samples[i] * Math.cos((2 * Math.PI * pitch * i) / RATE)
    b += samples[i] * Math.sin((2 * Math.PI * pitch * i) / RATE)
  }
  return (2 * Math.hypot(a, b)) / (last - first)
}
start(async () => {
  BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true)
  // The voice is a tone of its own that the test switches on and off.
  await run(`{
    const a=new AudioContext(),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination()
    o.frequency.value=300;g.gain.value=0;o.connect(g).connect(d);o.start()
    window.talk=on=>{g.gain.value=on?.4:0}
    const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');setInterval(()=>{x.fillRect(0,0,640,360)},30)
    navigator.mediaDevices.getUserMedia=async q=>q.video?c.captureStream():d.stream
    const wav=(hz,seconds)=>{const n=48000*seconds,v=new DataView(new ArrayBuffer(44+n*2)),s=(at,t)=>[...t].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)))
      s(0,'RIFF');v.setUint32(4,36+n*2,true);s(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);s(36,'data');v.setUint32(40,n*2,true)
      for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.sin(2*Math.PI*hz*i/48000)*16000,true);return v}
    const box=new DataTransfer();box.items.add(new File([wav(1000,14)],'One.wav',{type:'audio/wav'}));box.items.add(new File([wav(2000,20)],'Two.wav',{type:'audio/wav'}))
    const el=document.querySelector('[aria-label="Choose music"]');el.files=box.files;el.dispatchEvent(new Event('change',{bubbles:true}));0}`)
  await delay(1200)
  await click('Camera · Off')
  await click('Mic · Off').catch(() => click('Microphone · Off'))
  await run(
    `[...document.querySelectorAll('label')].find(l=>/every scene/.test(l.innerText)).querySelector('input').click();0`,
  )
  await click('Just chatting')
  await click('Record')
  await waitFor('Recording')
  await delay(5000)
  await run('talk(true);0')
  await delay(4000)
  await run('talk(false);0')
  await delay(9000)
  await click('■ Stop recording')
  await waitFor('Preview')
  const raw = await decode(
    path.join(tmp, 'sample.mp4'),
    ...['-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le'],
  )
  const all = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2)
  const levels = []
  for (let at = 0; at + 0.5 <= all.length / RATE; at += 0.5)
    levels.push([300, 1000, 2000].map((pitch) => +strength(all, at, at + 0.5, pitch).toFixed(4)))
  console.log(levels.map((level, i) => `${i / 2}s ${level.join(' ')}`).join('\n'))
  const talking = levels.map(([voice]) => voice > 0.05)
  const [from, to] = [talking.indexOf(true), talking.lastIndexOf(true)]
  const song = levels.map(([, one, two]) => Math.max(one, two))
  const before = song[from - 2]
  const during = song[to - 1]
  assert(before > 0.004, 'Music is heard under the scene')
  assert(during < before * 0.6, 'It drops while someone talks')
  const later = levels.slice(to + 5)
  assert(
    later.some(([, one, two]) => Math.max(one, two) > before * 0.8),
    'It comes back',
  )
  assert(later.at(-3)[2] > later.at(-3)[1], 'The next song follows by itself')
  console.log('Music passed')
})
