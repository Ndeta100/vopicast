const { app, dialog, BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'vopicast-'))
console.log(tmp)
app.setPath('userData', tmp)
app.setPath('videos', tmp)
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
// Chromium's capture process crashes when its fake camera uses GPU buffers.
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
dialog.showSaveDialog = async () => ({ filePath: path.join(tmp, 'sample.mp4') })
app.once('browser-window-created', (_, win) => require('./unseen.cjs')(win))
// A window that nobody can see must still be drawn.
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
require('../desktop/main.cjs')
const delay = (n) => new Promise((resolve) => setTimeout(resolve, n))
let receiver
async function test() {
  await app.whenReady()
  await delay(2400)
  const vault = require('../desktop/accounts/destination.cjs')(tmp, require('electron').safeStorage)
  const assert = require('node:assert/strict')
  const record = { server: 'rtmps://example.com/live', key: 'synthetic-secret' }
  await vault.save(record)
  assert.equal(await vault.server(), record.server)
  assert.equal((await vault.resolve({ saved: true, server: record.server })).key, record.key)
  await assert.rejects(() => vault.resolve({ saved: true, server: 'rtmps://example.org/live' }))
  assert(!fs.readFileSync(path.join(tmp, 'destination.bin')).includes(record.key))
  await vault.clear()
  assert.equal(await vault.server(), '')
  console.log('Windows credential storage passed')
  const studio = BrowserWindow.getAllWindows()[0]
  const web = studio.webContents
  const run = (s) => web.executeJavaScript(s, true)
  const click = async (name) => {
    console.log('Clicking', name)
    if (name === 'Record')
      console.log(
        'Source status',
        await run(`[...document.querySelectorAll('.source')].map(b=>b.innerText)`),
      )
    for (let i = 0; i < 90; i++) {
      if (
        await run(
          "Array.from(document.querySelectorAll('button')).some(b=>!b.disabled&&(b.getAttribute('aria-label')||b.innerText.trim())===" +
            JSON.stringify(name) +
            ')',
        )
      )
        break
      await delay(200)
    }
    await run(
      "Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')||b.innerText.trim())===" +
        JSON.stringify(name) +
        ').click()',
    )
    await delay(800)
  }
  const check = async () =>
    console.log(
      await run(
        'document.querySelectorAll("header,footer,[role=status]").length ? [...document.querySelectorAll("header,footer,[role=status]")].map(e=>e.innerText).join(" "):"empty"',
      ),
    )
  if (Number(process.env.VOPICAST_TEST_SECONDS) > 60) {
    await run(`(()=>{
      const fixture=document.createElement('canvas')
      fixture.width=1920;fixture.height=1080
      const context=fixture.getContext('2d')
      function draw(){
        const t=performance.now()/1000
        context.fillStyle='#192137'
        context.fillRect(0,0,1920,1080)
        context.fillStyle='#b594ff'
        context.fillRect(Math.floor((t*300)%1840),0,80,1080)
        context.fillStyle='#ffffff'
        context.font='72px monospace'
        context.fillText(t.toFixed(2),760,540)
      }
      draw()
      setInterval(draw,33)
      const getMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia=async constraints=>constraints.video?fixture.captureStream(30):getMedia(constraints)
    })()`)
  }
  await click('Camera · Off')
  await click('Mic · Off')
  for (const name of ['Camera', 'Mic'])
    assert(
      await run(`!!document.querySelector('[aria-label="${name} · On"]')`),
      name + ' did not stay on',
    )
  await check()
  await click('Record')
  await delay(2400)
  await check()
  await click('■ Stop recording')
  await delay(900)
  await check()
  receiver = spawn(
    require('ffmpeg-static'),
    [
      '-loglevel',
      'warning',
      '-listen',
      '1',
      '-i',
      'rtmp://127.0.0.1:19467/live/test',
      '-c',
      'copy',
      path.join(tmp, 'stream.flv'),
    ],
    { windowsHide: true },
  )
  receiver.stderr.on('data', (d) => console.log(d.toString()))
  await click('Go live')
  await click('Other')
  await run(
    `let el=document.querySelector('input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'rtmp://127.0.0.1:19467/live');el.dispatchEvent(new Event('input',{bubbles:true}));{const k=document.querySelector('[name=secret]');if(k)k.value='test'}`,
  )
  await click('Start stream')
  const connecting = Date.now()
  while (
    !(await run("document.querySelector('header .state').dataset.state.includes('Sending')"))
  ) {
    if (Date.now() - connecting > 20000) throw Error('Did not connect')
    await delay(200)
  }
  console.log('Connected after ms', Date.now() - connecting)
  const seconds = Math.max(6, Number(process.env.VOPICAST_TEST_SECONDS) || 6)
  if (seconds > 60) studio.hide()
  for (let i = 0; i < seconds; i += 30) {
    await delay(Math.min(seconds - i, 30) * 1000)
    if (!(await run(`document.querySelector('header .state').dataset.state.includes('Sending')`))) {
      await check()
      throw Error('Stream interrupted')
    }
    console.log(
      'Seconds',
      Math.min(seconds, i + 30),
      'Working set MB',
      app.getAppMetrics().map((m) => Math.round(m.memory.workingSetSize / 1024)),
    )
  }
  await check()
  if (!(await run(`document.querySelector('header .state').dataset.state.includes('Sending')`)))
    throw Error('No stream progress')
  await click('Be right back')
  await click('■ End stream')
  await delay(3000)
  await check()
  for (const name of ['sample.mp4', 'stream.flv']) {
    if (fs.statSync(path.join(tmp, name)).size < 1000) throw Error('Empty output')
  }
  console.log(
    fs
      .readdirSync(tmp)
      .filter((n) => /mp4|flv/.test(n))
      .map((n) => [n, fs.statSync(path.join(tmp, n)).size]),
  )
}
setTimeout(
  () => {
    receiver?.kill()
    app.exit(2)
  },
  60000 + (Number(process.env.VOPICAST_TEST_SECONDS) || 0) * 1000,
)
test()
  .then(() => {
    receiver?.kill()
    app.exit(0)
  })
  .catch((e) => {
    console.error(e)
    receiver?.kill()
    app.exit(1)
  })
