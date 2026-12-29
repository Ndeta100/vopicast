// A graphics encoder that fails during a stream must hand over to the processor.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { start, run, click, goLive, receive, waitFor, delay, tmp } =
  require('./studio.cjs')('fallback')
const address = 'rtmp://127.0.0.1:19483/live'
start(async () => {
  receive(address + '/test', 'first.flv')
  await goLive(address)
  await waitFor('Sending')
  await delay(1500)
  await run(`VideoEncoder.prototype.encode=()=>{throw Error('Simulated driver fault')};0`)
  await waitFor('Reconnecting')
  receive(address + '/test', 'second.flv')
  await waitFor('Sending')
  await delay(3000)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(500)
  for (const name of ['first.flv', 'second.flv'])
    assert(fs.statSync(path.join(tmp, name)).size > 10000, name + ' is empty')
  console.log('Processor fallback passed')
})
