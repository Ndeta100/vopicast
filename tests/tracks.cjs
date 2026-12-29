// Records with separate sound tracks. Each track must hold only its own sound and match the mix.
const assert = require('node:assert/strict')
const path = require('node:path')
const { start, run, click, waitFor, delay, decode, tmp } = require('./studio.cjs')('tracks')
const RATE = 48000
start(async () => {
  // A microphone that hums at 500 Hz and a screen that plays 2000 Hz.
  await run(`{const a=new AudioContext({sampleRate:48000});const tone=f=>{const o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination();o.frequency.value=f;g.gain.value=.1;o.connect(g).connect(d);o.start();return d.stream}
    const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d');setInterval(()=>{x.fillStyle='hsl('+performance.now()/9%360+' 60% 50%)';x.fillRect(0,0,1280,720)},16)
    navigator.mediaDevices.getUserMedia=async()=>tone(500)
    navigator.mediaDevices.getDisplayMedia=async()=>new MediaStream([...c.captureStream(60).getTracks(),...tone(2000).getTracks()]);0}`)
  await click('Settings')
  await run(
    `[...document.querySelectorAll('.settings label')].find(l=>l.innerText.includes('Separate audio')).querySelector('input').click();document.querySelector('.settings').close();0`,
  )
  await click('Screen · Off')
  await delay(500)
  await run(
    `document.querySelector('dialog[open] .choices button, dialog[open] li button, dialog[open] [data-index]')?.click();0`,
  )
  await delay(1500)
  await click('Mic · Off')
  await delay(1500)
  await click('Record')
  await waitFor('Recording')
  await delay(6000)
  await click('■ Stop recording')
  await waitFor('Preview')
  const file = path.join(tmp, 'sample.mp4')
  const strength = async (track, pitch) => {
    const raw = await decode(
      file,
      ...['-map', '0:a:' + track, '-ac', '1', '-ar', String(RATE), '-f', 'f32le'],
    )
    const all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
    assert(all.length > RATE * 4, 'Track ' + track + ' is too short')
    let a = 0,
      b = 0
    for (let i = RATE * 2; i < RATE * 3; i++) {
      a += all[i] * Math.cos((2 * Math.PI * pitch * i) / RATE)
      b += all[i] * Math.sin((2 * Math.PI * pitch * i) / RATE)
    }
    return (2 * Math.hypot(a, b)) / RATE
  }
  const table = []
  for (const track of [0, 1, 2, 3])
    table.push([await strength(track, 500), await strength(track, 2000)])
  console.log('Voice and game by track', table)
  const [mix, mic, game, music] = table
  assert(mix[0] > 0.01 && mix[1] > 0.003, 'The mix has both')
  assert(mic[0] > 0.01 && mic[1] < mic[0] / 200, 'Only the voice')
  assert(game[1] > 0.003 && game[0] < game[1] / 200, 'Only the game')
  assert(music[0] < 1e-4 && music[1] < 1e-4, 'No music was playing')
  console.log('Tracks passed')
})
