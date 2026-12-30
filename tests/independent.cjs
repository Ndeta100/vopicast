// Recording must survive a stream outage, and closing the window must end both cleanly.
const { app, dialog, BrowserWindow, globalShortcut } = require('electron')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'vopicast-independent-'))
app.setPath('userData', tmp)
app.setPath('videos', tmp)
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
// Chromium's capture process crashes when its fake camera uses GPU buffers.
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
let answer = 1,
  asked = 0,
  receiver
dialog.showMessageBox = async () => (asked++, { response: answer })
const keys = {}
globalShortcut.register = (key, fn) => ((keys[key] = fn), true)
app.on('window-all-closed', () => {}) // Stay alive to inspect the files.
app.quit = () => {}
app.once('browser-window-created', (_, win) => require('./unseen.cjs')(win))
// A window that nobody can see must still be drawn.
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
require('../desktop/main.cjs')
const delay = (n) => new Promise((resolve) => setTimeout(resolve, n))
const address = 'rtmp://127.0.0.1:19479/live'
function listen(name) {
  const file = path.join(tmp, name + '.flv')
  receiver = spawn(
    require('ffmpeg-static'),
    ['-loglevel', 'error', '-listen', '1', '-i', address + '/test', '-c', 'copy', file],
    { windowsHide: true },
  )
}
async function test() {
  await app.whenReady()
  await delay(2000)
  const win = BrowserWindow.getAllWindows()[0]
  const run = (s) => win.webContents.executeJavaScript(s, true)
  const shot = async (name) => {
    const image = await win.webContents.capturePage()
    fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
  }
  const click = async (name, prefix) => {
    const ok = await run(
      `(()=>{const b=[...document.querySelectorAll('button')].find(b=>{const t=b.getAttribute('aria-label')||b.innerText.trim();return !b.disabled&&(${!!prefix}?t.startsWith(${JSON.stringify(name)}):t===${JSON.stringify(name)})});b?.click();return !!b})()`,
    )
    assert(ok, 'Missing button ' + name)
    await delay(500)
  }
  const state = () => run("document.querySelector('header .state').dataset.state")
  async function waitFor(text) {
    for (let i = 0; i < 100; i++) {
      if ((await state()).includes(text)) return
      await delay(200)
    }
    throw Error('Timed out waiting for ' + text + ', saw ' + (await state()))
  }
  await shot('1-start')
  await click('Talk to camera', true)
  for (let i = 0; i < 50; i++) {
    if (await run(`!!document.querySelector('[aria-label="Mic · On"]')`)) break
    await delay(200)
  }
  console.log(await run("document.querySelector('aside').innerText.replaceAll('\\n',' ')"))
  console.log(await run("document.querySelector('footer').innerText"))
  assert(await run(`!!document.querySelector('[aria-label="Camera · On"]')`))
  assert(await run(`!!document.querySelector('[aria-label="Mic · On"]')`))
  console.log('One-click setup passed')
  keys['Control+Shift+F5']()
  await delay(300)
  assert(
    (await run("document.querySelector('.program .line').innerText")).includes('Be right back'),
  )
  keys['Control+Shift+F2']()
  keys['Control+Shift+F10']()
  await delay(300)
  await click('Go live')
  assert(await run("document.querySelector('.checks').innerText.includes('Microphone is muted')"))
  await shot('2-go-live')
  await click('Cancel')
  keys['Control+Shift+F10']()
  console.log('Global shortcuts and preflight passed')
  listen('first')
  await click('Go live')
  await click('Other')
  await run(
    `let el=document.querySelector('input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'${address}');el.dispatchEvent(new Event('input',{bubbles:true}));{const k=document.querySelector('[name=secret]');if(k)k.value='test'};const keep=[...document.querySelectorAll('dialog[open] label')].find(l=>l.innerText.includes('save a recording')).querySelector('input');if(!keep.checked)keep.click()`,
  )
  await click('Start stream')
  await waitFor('Sending + recording')
  await delay(2500)
  await shot('3-live')
  receiver.kill()
  await waitFor('Reconnecting')
  assert((await state()).includes('recording'))
  listen('second')
  await waitFor('Sending + recording')
  await delay(2000)
  win.close()
  await delay(500)
  assert.equal(asked, 1)
  assert((await state()).includes('Sending'), 'Keep going must not interrupt the stream')
  answer = 0
  win.close()
  for (let i = 0; i < 75 && !win.isDestroyed(); i++) await delay(200)
  assert(win.isDestroyed(), 'Window stayed open')
  await delay(800)
  const file = fs.readdirSync(path.join(tmp, 'Vopicast')).map((n) => path.join(tmp, 'Vopicast', n))
  assert.equal(file.length, 1)
  const probe = spawn(require('ffmpeg-static'), ['-i', file[0], '-f', 'null', '-'], {
    windowsHide: true,
  })
  let log = ''
  probe.stderr.on('data', (d) => (log += d))
  await new Promise((resolve) => probe.once('close', resolve))
  const time = log.match(/time=(\d+):(\d+):([\d.]+)(?![\s\S]*time=)/)
  const seconds = +time[1] * 3600 + +time[2] * 60 + +time[3]
  console.log('One recording across the outage, seconds', seconds)
  assert(seconds > 8)
  assert(fs.statSync(path.join(tmp, 'second.flv')).size > 1000)
  console.log('Close confirmation passed', tmp)
}
const finish = (code) => {
  receiver?.kill()
  app.exit(code)
}
setTimeout(() => finish(2), 60000)
test()
  .then(() => finish(0))
  .catch((e) => {
    console.error(e)
    finish(1)
  })
