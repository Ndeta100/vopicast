// Exercise the packaged bridge and a simulated permission denial without opening any media.
const assert = require('node:assert/strict')
const { start, run, click, delay } = require('./studio.cjs')('inventory')
start(async () => {
  await click('Settings')
  await click('Refresh Windows devices')
  for (
    let i = 0;
    i < 60 &&
    (await run("document.querySelector('.settings').innerText.includes('Checking Windows…')"));
    i++
  )
    await delay(100)
  assert.match(await run("document.querySelector('.settings').innerText"), /Active inputs/)
  await run(`{
    window.requests = []
    navigator.mediaDevices.getUserMedia = async options => {
      window.requests.push(Object.keys(options))
      throw new DOMException('Denied', 'NotAllowedError')
    }
    true
  }`)
  await click('Test mic only')
  assert.deepEqual(await run('window.requests'), [['audio']])
  assert.match(await run("document.querySelector('.settings').innerText"), /Mic access blocked/)
  console.log('Windows inventory and mic-only permission check passed')
})
