// Breaks the window while live and recording. It has to come back and the recording has to play.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { BrowserWindow } = require('electron')
const studio = require('./studio.cjs')('crash')
const { start, run, click, waitFor, delay, receive, goLive, decode, tmp } = studio

const message = () => run("document.querySelector('.toast')?.innerText || ''")
async function comeBack() {
  for (let i = 0; i < 60; i++) {
    await delay(250)
    const text = await Promise.race([message().catch(() => ''), delay(1000)])
    if (text?.includes('started again')) return text
  }
  throw Error('The window did not come back')
}
start(async () => {
  console.log(tmp)
  const contents = BrowserWindow.getAllWindows()[0].webContents
  receive('rtmp://127.0.0.1:19483/live/test', 'live.flv')
  await delay(700)
  // Small enough for a PC without a graphics card, which has to do both on the processor.
  await run(
    `{const el=document.querySelector('header select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'720p30');el.dispatchEvent(new Event('change',{bubbles:true}));0}`,
  )
  await click('Record')
  await waitFor('Recording')
  await goLive('rtmp://127.0.0.1:19483/live')
  await waitFor('Sending')
  await delay(4000)
  contents.forcefullyCrashRenderer()
  const text = await comeBack()
  assert(text.includes('Your stream has stopped'), text)
  await click('Go live again')
  assert.equal(await run("document.querySelector('dialog.stream').open"), true)
  await run("document.querySelector('dialog.stream').close();0")
  const video = await decode(path.join(tmp, 'sample.mp4'), '-map', '0:v', '-f', 'framemd5')
  assert(video.toString().split('\n').length > 60, 'The recording is too short')

  // A fault inside the window, without a crash of the process.
  await run("window.studio.failed('Error: made up for this test');0")
  assert((await comeBack()).includes('had a problem'))
  const log = fs.readFileSync(path.join(tmp, 'problems.log'), 'utf8')
  assert(log.includes('live: true, recording: true') && log.includes('made up for this test'))
  console.log('Crash recovery passed')
})
