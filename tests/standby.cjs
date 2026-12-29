// One local receiver stays connected across an actual renderer crash.
const { BrowserWindow } = require('electron')
const path = require('node:path')
const assert = require('node:assert/strict')
// Without the broadcaster, so viewers get the standby picture instead of the real one.
const broadcasting = require('../desktop/output/broadcaster.cjs')
const { createBroadcaster } = broadcasting
broadcasting.createBroadcaster = (log) => ({ ...createBroadcaster(log), start: () => false })
const { start, run, click, waitFor, delay, receive, goLive, decode, tmp } =
  require('./studio.cjs')('standby')
start(async () => {
  const address = 'rtmp://127.0.0.1:19520/live'
  receive(address + '/test', 'recovered.flv')
  await goLive(address)
  await waitFor('Sending')
  await delay(2500)
  BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer()
  await delay(4500)
  assert.match(await run("document.querySelector('.standby').innerText"), /Live on standby/)
  await click('Resume broadcast')
  await waitFor('Sending')
  await delay(3500)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(1500)
  const frames = await decode(
    path.join(tmp, 'recovered.flv'),
    '-vf',
    'fps=2,scale=1:1',
    '-pix_fmt',
    'gray',
    '-f',
    'rawvideo',
  )
  console.log('Luma across window restart', [...frames])
  assert(frames.length >= 18 && frames.some((v) => v < 32) && frames.at(-1) > 32)
})
