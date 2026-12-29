// Two upright platforms at once. One loses its connection and comes back, then the other goes for
// good. The one that works must never notice.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app } = require('electron')
const { spawn } = require('node:child_process')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const helpers = require('./studio.cjs')('one-drops', 85000)
const { start, run, click, delay, tmp, waitFor, state, decode } = helpers
const servers = ['rtmp://127.0.0.1:19475/a', 'rtmp://127.0.0.1:19476/b']
function listen(address, file) {
  const child = spawn(
    require('ffmpeg-static'),
    [...['-loglevel', 'error', '-listen', '1', '-i', address], '-c', 'copy', path.join(tmp, file)],
    { windowsHide: true },
  )
  process.once('exit', () => child.kill())
  return child
}
const type = (at, value) =>
  run(
    `{const el=document.querySelectorAll('.stream input[type=url]')[${at}];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'${value}');el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
  )
const page = () => run(`document.body.innerText.replace(/\\s+/g, ' ')`)
async function until(what, check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return
    await delay(200)
  }
  throw Error('Timed out waiting for ' + what + ': ' + (await page()).slice(-400))
}
start(async () => {
  await click('Tall picture')
  await click('Camera · Off')
  const first = listen(servers[0] + '/one', 'first.flv')
  let second = listen(servers[1] + '/two', 'second.flv')
  await delay(700)
  await click('Go live')
  await click('Other')
  await type(0, servers[0])
  await run(`document.querySelector('[name=secret]').value='one';0`)
  await click('Stream to a second platform too')
  await type(1, servers[1])
  await run(`document.querySelector('[name=secret2]').value='two';0`)
  await click('Start stream')
  await waitFor('Sending')
  const footer = () => run(`document.querySelector('footer').innerText`)
  await until('both', async () => /Other and TikTok/.test(await footer()))
  const both = Date.now()
  await delay(3000)
  second.kill()
  await until('the drop', async () => !/Other and TikTok/.test(await footer()))
  console.log('One down:', await state(), '|', (await footer()).replace(/\s+/g, ' '))
  assert.match(await state(), /Sending/, 'The other one is still live')
  second = listen(servers[1] + '/two', 'again.flv')
  await until('the return', async () => /Other and TikTok/.test(await footer()))
  await delay(3000)
  const kept = Date.now() - both
  first.kill()
  await until('the first to go', async () => !/Other and TikTok/.test(await footer()))
  await delay(1500)
  console.log('First gone:', await state(), '|', (await footer()).replace(/\s+/g, ' '))
  assert.match(await state(), /Sending/, 'TikTok still has the picture')
  await click('■ End stream')
  await waitFor('Preview')
  await delay(1000)
  assert(fs.statSync(path.join(tmp, 'again.flv')).size > 100000, 'The second one came back')
  const raw = await decode(
    path.join(tmp, 'first.flv'),
    ...['-an', '-vf', 'scale=9:16', '-f', 'rawvideo', '-pix_fmt', 'gray'],
  )
  const pictures = raw.length / 144
  console.log(pictures, 'pictures in', (kept / 1000).toFixed(1), 'seconds')
  assert(pictures > (kept / 1000) * 20, 'The first one never paused')
  console.log('One drops passed')
})
