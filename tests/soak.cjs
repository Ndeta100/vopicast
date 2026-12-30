// A long 1080p60 stream and recording at the same time, with a game window shared and a very busy
// chat on the stream. Checks that nothing stops, leaks or drifts apart.
// SOAK_MINUTES sets the length. The default of 60 matches a real session. SOAK_TWO=1 adds a second
// platform, and a clip is saved at every reading.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow, desktopCapturer } = require('electron')
const quality = process.env.SOAK_QUALITY || '1080p60'
assert(['1080p30', '1080p60', '720p30'].includes(quality))
const generated = process.env.SOAK_GENERATED === '1'
if (generated)
  desktopCapturer.getSources = async () => [
    { id: 'window:1:0', name: 'Generated', thumbnail: null },
  ]
const checkSync = require('./sync-check.cjs')
const minutes = Number(process.env.SOAK_MINUTES) || 60
const receiverFile = minutes >= 480 ? 'stream.mkv' : 'stream.flv'
assert(Number.isFinite(minutes) && minutes > 0 && minutes <= 1440)
const { GAME, openGame, busyChat, showChat, share } = require('./stand-ins.cjs')
const helpers = require('./studio.cjs')(
  'soak',
  (minutes * 60 + (minutes >= 480 ? 1800 : 240)) * 1000,
)
const { start, run, state, click, waitFor, delay, receive, goLive, tmp } = helpers
const port = Number(process.env.SOAK_PORT || 19486)
assert(Number.isInteger(port) && port > 1023 && port <= 65535)
const ADDRESS = `rtmp://127.0.0.1:${port}/live`
const SECOND = 'rtmp://127.0.0.1:19489/live'

const memory = () =>
  Math.round(app.getAppMetrics().reduce((sum, m) => sum + m.memory.privateBytes, 0) / 1024)

start(async () => {
  console.log('Duration', minutes, 'minutes. Temporary outputs', tmp)
  const free = () => {
    const disk = fs.statfsSync(tmp)
    return disk.bavail * disk.bsize
  }
  if (minutes >= 480)
    assert(
      free() > 12e9 + minutes * 60 * (process.env.SOAK_TWO ? 4e6 : 2.6e6),
      'Insufficient space',
    )
  await run(`{
    const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d')
    const a=new AudioContext({sampleRate:48000}),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination()
    o.frequency.value=1000;g.gain.value=0;o.connect(g).connect(d);o.start()
    let was=false
    const draw=()=>{const on=performance.now()%1000<200
      x.fillStyle=on?'#fff':'#000';x.fillRect(0,0,1280,720)
      if(on!==was){g.gain.setValueAtTime(on?.5:0,a.currentTime);was=on}}
    setInterval(draw,16)
    navigator.mediaDevices.getUserMedia=async q=>q.video?c.captureStream():d.stream
    if(${generated}) navigator.mediaDevices.getDisplayMedia=async ()=>c.captureStream(60)
    0
  }`)
  await run(busyChat)
  if (generated) {
    await click('Settings')
    await run(
      `[...document.querySelectorAll('.settings label')].filter(l=>/Direct3D 11/.test(l.innerText)).forEach(l=>l.querySelector('input').click());true`,
    )
    await run("document.querySelector('.settings').close();true")
  } else openGame({ small: true })
  await delay(3000)
  await run(
    `{const el=document.querySelector('[aria-label=Quality]');el.value='${quality}';el.dispatchEvent(new Event('change',{bubbles:true}));0}`,
  )
  await share(helpers, generated ? 'Generated' : GAME)
  await delay(500)
  await click('Camera · Off')
  await click('Mic · Off')
  // The flashing camera fills the picture for the sound check. The game stays shared behind it.
  if (!generated) await click('Just chatting')
  else {
    await delay(800)
    console.log(
      'Compositor',
      await run(
        "document.querySelector('canvas[data-compositor]')?.dataset.compositor || 'standard'",
      ),
    )
  }
  await showChat(helpers)
  receive(ADDRESS + '/test', receiverFile)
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
  let previous
  const every = Math.min(60, minutes * 15)
  while (Date.now() - began < minutes * 60000) {
    for (let left = every; left > 0; left -= 5) {
      await delay(Math.min(left, 5) * 1000)
      if (generated) {
        const warning = await run("document.querySelector('.heard')?.textContent")
        assert(!warning, `Mic interrupted at ${Date.now() - began} ms: ${warning}`)
      }
    }
    assert.equal(await state(), 'Sending + recording', 'Output was interrupted')
    assert(free() > 8e9, 'Disk reserve reached')
    if (!generated)
      await click('Save clip').catch((error) => console.log(error.message.slice(0, 60)))
    used.push(memory())
    const footer = await run(`document.querySelector('footer').innerText.replace(/\\s+/g,' ')`)
    if (generated) {
      const reading = {
        time: new Date().toISOString(),
        elapsed: Date.now() - began,
        memory: used.at(-1),
        free: free(),
        footer,
      }
      for (const file of ['sample.mp4', receiverFile])
        reading[file] = fs.statSync(path.join(tmp, file)).size
      if (previous)
        for (const file of ['sample.mp4', receiverFile])
          assert(reading[file] > previous[file], file + ' stopped growing')
      previous = reading
      fs.appendFileSync(path.join(tmp, 'measurements.jsonl'), JSON.stringify(reading) + '\n')
    }
    console.log(((Date.now() - began) / 60000).toFixed(1), 'min', used.at(-1), 'MB', footer)
  }
  await click('■ Stop recording')
  await waitFor('Sending')
  for (let i = 0; i < 300 && (await state()) !== 'Sending'; i++) await delay(200)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(2000)

  const length = minutes * 60
  for (const name of ['sample.mp4', receiverFile]) {
    const file = path.join(tmp, name)
    console.log(name, Math.round(fs.statSync(file).size / 1e6), 'MB')
    await checkSync(file, length)
  }
  // Compare with the level after the first tenth, once caches have filled.
  const settled = used[Math.floor(used.length / 10)]
  console.log('Memory, MB: settled', settled, 'end', used.at(-1), 'most', Math.max(...used))
  if (minutes >= 10) assert(used.at(-1) < settled * 1.15 + 40, 'Memory keeps growing')
  fs.rmSync(path.join(tmp, 'sample.mp4'))
  fs.rmSync(path.join(tmp, receiverFile), { force: true })
  console.log('Soak passed')
})
