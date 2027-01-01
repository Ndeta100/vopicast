// A stream that loses its connection once, and the report it leaves behind.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { app, BrowserWindow } = require('electron')
const ffmpeg = require('ffmpeg-static')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, delay, waitFor, goLive, tmp } = require('./studio.cjs')('report', 110000)
const SERVER = 'rtmp://127.0.0.1:19583/live'

start(async () => {
  console.log(tmp)
  const studio = BrowserWindow.getAllWindows()[0]
  const shot = async (name) =>
    fs.writeFileSync(
      path.join(tmp, name + '.png'),
      (await studio.webContents.capturePage()).toPNG(),
    )
  let receiver
  const receive = (file) => {
    const where = ['-listen', '1', '-i', SERVER + '/test', '-c', 'copy', path.join(tmp, file)]
    receiver = spawn(ffmpeg, ['-loglevel', 'error', ...where], { windowsHide: true })
    process.once('exit', () => receiver.kill())
  }
  const shown = () => run(`document.querySelector('dialog.report').open`)
  const text = () => run(`document.querySelector('dialog.report').innerText`)
  assert(!(await run(`document.querySelector('footer').innerText`)).includes('Last stream'))
  await click('Camera · Off')
  await click('Mic · Off')
  receive('one.flv')
  await goLive(SERVER)
  await waitFor('Sending')
  await delay(20000)
  assert.match(await run(`document.querySelector('header time').innerText`), /^00:[12]\d$/)
  receiver.kill()
  await waitFor('Reconnecting')
  receive('two.flv')
  await waitFor('Sending')
  await delay(44000)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(700)
  assert(await shown(), 'The report opens after a real stream')
  const said = await text()
  console.log(said)
  assert.match(said, /Connection to your platform lost, back after \d+ s/)
  assert.match(said, /1 min/)
  assert.match(said, /Mbps/)
  assert(!said.includes('test'), 'The key stays out of the report')
  await shot('dark')
  await run(`document.querySelector('dialog.report').close();0`)
  await click('Toggle theme')
  await click('Last stream')
  assert(await shown())
  await delay(400)
  await shot('light')
  await click('Done')
  // Still there the next day.
  // From outside, because the window stops a page that reloads itself.
  studio.webContents.reload()
  await delay(2500)
  assert(!(await shown()), 'Only opens by itself right after a stream')
  await click('Last stream')
  assert.equal(await text(), said)
  console.log('Report passed')
})
