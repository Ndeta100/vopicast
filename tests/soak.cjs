// A long 1080p60 stream and recording at the same time, with a game window shared and a very busy
// chat on the stream. Checks that nothing stops, leaks or drifts apart.
// SOAK_MINUTES sets the length. The default of 60 matches a real session. SOAK_TWO=1 adds a second
// platform, and a clip is saved at every reading.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow } = require('electron')
const checkSync = require('./sync-check.cjs')
const minutes = Number(process.env.SOAK_MINUTES) || 60
const { GAME, openGame, busyChat, showChat, share } = require('./stand-ins.cjs')
const helpers = require('./studio.cjs')('soak', (minutes * 60 + 240) * 1000)
const { start, run, state, click, waitFor, delay, receive, goLive, tmp } = helpers
const ADDRESS = 'rtmp://127.0.0.1:19486/live'
const SECOND = 'rtmp://127.0.0.1:19489/live'

const memory = () =>
  Math.round(app.getAppMetrics().reduce((sum, m) => sum + m.memory.privateBytes, 0) / 1024)

start(async () => {
  await run(`{
    const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d')
    const a=new AudioContext({sampleRate:48000}),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination()
    o.frequency.value=1000;g.gain.value=0;o.connect(g).connect(d);o.start()
    let was=false
    const draw=()=>{const on=performance.now()%1000<200
      x.fillStyle=on?'#fff':'#000';x.fillRect(0,0,1280,720)
      if(on!==was){g.gain.setValueAtTime(on?.5:0,a.currentTime);was=on}}
    setInterval(draw,16)
    navigator.mediaDevices.getUserMedia=async q=>q.video?c.captureStream():d.stream;0
  }`)
  await run(busyChat)
  openGame({ small: true })
  await delay(3000)
  await run(
    `{const el=document.querySelector('[aria-label=Quality]');el.value='1080p60';el.dispatchEvent(new Event('change',{bubbles:true}));0}`,
  )
  await share(helpers, GAME)
  await delay(500)
  await click('Camera · Off')
  await click('Mic · Off')
  // The flashing camera fills the picture for the sound check. The game stays shared behind it.
  await click('Just chatting')
  await showChat(helpers)
  receive(ADDRESS + '/test', 'stream.flv')
  if (process.env.SOAK_TWO) {
    // A second, upright platform beside it, which doubles the drawing and the encoding.
    receive(SECOND + '/test', 'second.flv')
    await click('Go live')
    await click('Other')
    const fill = (at, value) =>
      run(
        `{const el=document.querySelectorAll('.stream input[type=url]')[${at}];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'${value}');el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
      )
    await fill(0, ADDRESS)
    await run(`document.querySelector('[name=secret]').value='test';0`)
    await click('Stream to a second platform too')
    await fill(1, SECOND)
    await run(`document.querySelector('[name=secret2]').value='test';0`)
    await click('Start stream')
  } else await goLive(ADDRESS)
  await waitFor('Sending')
  await click('Record')
  await waitFor('Sending + recording')
  // Most people play with the studio behind a game.
  BrowserWindow.getAllWindows()[0].hide()
  const began = Date.now()
  const used = []
  const every = Math.min(60, minutes * 15)
  while (Date.now() - began < minutes * 60000) {
    await delay(every * 1000)
    assert.equal(await state(), 'Sending + recording', 'Output was interrupted')
    await click('Save clip').catch((error) => console.log(error.message.slice(0, 60)))
    used.push(memory())
    const footer = await run(`document.querySelector('footer').innerText.replace(/\\s+/g,' ')`)
    console.log(((Date.now() - began) / 60000).toFixed(1), 'min', used.at(-1), 'MB', footer)
  }
  await click('■ Stop recording')
  await waitFor('Sending')
  for (let i = 0; i < 300 && (await state()) !== 'Sending'; i++) await delay(200)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(2000)

  const length = minutes * 60
  for (const name of ['sample.mp4', 'stream.flv']) {
    const file = path.join(tmp, name)
    console.log(name, Math.round(fs.statSync(file).size / 1e6), 'MB')
    await checkSync(file, length)
  }
  // Compare with the level after the first tenth, once caches have filled.
  const settled = used[Math.floor(used.length / 10)]
  console.log('Memory, MB: settled', settled, 'end', used.at(-1), 'most', Math.max(...used))
  if (minutes >= 10) assert(used.at(-1) < settled * 1.15 + 40, 'Memory keeps growing')
  fs.rmSync(path.join(tmp, 'sample.mp4'))
  fs.rmSync(path.join(tmp, 'stream.flv'), { force: true })
  console.log('Soak passed')
})
