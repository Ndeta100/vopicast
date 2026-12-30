// A successful loopback activation can still deliver silence with no rendering endpoint.
require('electron').app.commandLine.appendSwitch('use-fake-device-for-media-stream')
const assert = require('node:assert/strict')
const { GAME, openGame, share } = require('./stand-ins.cjs')
const studio = require('./studio.cjs')('silent-game')
const { start, run, click, waitFor, delay } = studio

start(async () => {
  openGame()
  await run(`{
    navigator.mediaDevices.enumerateDevices = async () => []
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    0
  }`)
  await delay(2500)
  await share(studio, GAME)
  for (let i = 0; i < 50; i++) {
    if (
      await run(
        "[...document.querySelectorAll('button')].some(b=>!b.disabled && b.innerText.trim()==='Record')",
      )
    )
      break
    await delay(200)
  }
  await click('Record')
  await waitFor('Recording')
  let warned = false
  for (let i = 0; i < 40 && !warned; i++) {
    await delay(250)
    warned = await run("document.body.innerText.includes('No game sound detected')")
  }
  await click('■ Stop recording')
  await waitFor('Preview')
  assert(warned, 'Silent game capture with no playback endpoint needs a warning')
  console.log('Missing playback endpoint warning passed')
})
