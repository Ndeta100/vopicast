const { app, BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'vopicast-recovery-'))
app.setPath('userData', tmp)
app.setPath('videos', tmp)
app.once('browser-window-created', (_, win) => {
  require('./unseen.cjs')(win)
  win.once('show', () => win.hide())
})
require('../desktop/main.cjs')
const delay = (n) => new Promise((resolve) => setTimeout(resolve, n))
let receiver
const address = 'rtmp://127.0.0.1:19473/live'
function listen(name) {
  receiver = spawn(
    require('ffmpeg-static'),
    [
      '-loglevel',
      'error',
      '-listen',
      '1',
      '-i',
      address + '/test',
      '-c',
      'copy',
      path.join(tmp, name + '.flv'),
    ],
    { windowsHide: true },
  )
}
async function test() {
  await app.whenReady()
  await delay(2400)
  const web = BrowserWindow.getAllWindows()[0].webContents
  const run = (s) => web.executeJavaScript(s, true)
  const click = async (name) => {
    await run(
      `[...document.querySelectorAll('button')].find(b=>b.innerText.trim()===${JSON.stringify(name)}).click()`,
    )
    await delay(400)
  }
  async function waitFor(state) {
    for (let i = 0; i < 80; i++) {
      const label = await run("document.querySelector('header .state').dataset.state")
      if (label.includes(state)) {
        console.log(label)
        return
      }
      await delay(250)
    }
    throw Error('Timed out waiting for ' + state)
  }
  listen('first')
  await click('Go live')
  await click('Other')
  await run(
    `let el=document.querySelector('input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'${address}');el.dispatchEvent(new Event('input',{bubbles:true}));{const k=document.querySelector('[name=secret]');if(k)k.value='test'}`,
  )
  await click('Start stream')
  await waitFor('Sending')
  await delay(2500)
  receiver.kill()
  await waitFor('Reconnecting')
  listen('second')
  await waitFor('Sending')
  await delay(2500)
  await click('■ End stream')
  await waitFor('Preview')
  await delay(1000)
  console.log(tmp, fs.statSync(path.join(tmp, 'second.flv')).size)
  if (fs.statSync(path.join(tmp, 'second.flv')).size < 1000) throw Error('Recovery failed')
}
setTimeout(() => {
  receiver?.kill()
  app.exit(2)
}, 65000)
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
