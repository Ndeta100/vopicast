const { app, BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
process.on('uncaughtException', (e) => {
  console.error(e)
  receiver?.kill()
  app.exit(1)
})
const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'vopicast-switch-'))
console.log(tmp)
app.setPath('userData', tmp)
app.setPath('videos', tmp)
require('../desktop/main.cjs')
const delay = (n) => new Promise((resolve) => setTimeout(resolve, n))
let receiver
async function test() {
  await app.whenReady()
  await delay(2400)
  const studio = BrowserWindow.getAllWindows()[0]
  const web = studio.webContents
  const run = (s) => web.executeJavaScript(s, true)
  const click = async (name) => {
    const found = await run(
      `(()=>{const b=[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.innerText.trim()===${JSON.stringify(name)});b?.click();return !!b})()`,
    )
    if (!found) throw Error('Missing button ' + name)
    await delay(900)
  }
  for (const [name, color] of [
    ['A', 'red'],
    ['B', 'blue'],
  ]) {
    const target = new BrowserWindow({
      width: 440,
      height: 360,
      x: name === 'A' ? 10 : 470,
      y: 20,
      backgroundColor: color,
      alwaysOnTop: true,
      autoHideMenuBar: true,
      webPreferences: { backgroundThrottling: false },
    })
    await target.loadURL(
      'data:text/html,' +
        encodeURIComponent(
          '<title>Vopicast synthetic ' +
            name +
            '</title><body style="background:' +
            color +
            ';color:white;font:60px Arial">' +
            name +
            '<script>setInterval(()=>document.body.textContent=Date.now(),80)</script>',
        ),
    )
  }
  studio.focus()
  await delay(1000)
  async function pick(name) {
    for (let i = 0; i < 20; i++) {
      if (await run("!!document.querySelector('dialog[open] .choices')")) break
      await delay(200)
    }
    await click(name === 'Cancel' ? name : 'Vopicast synthetic ' + name)
    await delay(1400)
    const pixel = await run(
      `Array.from(document.querySelector('canvas').getContext('2d').getImageData(960,720,1,1).data)`,
    )
    console.log(name, pixel)
    if (name === 'B' ? pixel[0] > 50 || pixel[2] < 200 : pixel[0] < 200 || pixel[2] > 50)
      throw Error('Incorrect source color')
  }
  await run(`document.querySelector('[aria-label="Screen · Off"]').click()`)
  await pick('A')
  receiver = spawn(
    require('ffmpeg-static'),
    [
      '-loglevel',
      'error',
      '-listen',
      '1',
      '-i',
      'rtmp://127.0.0.1:19468/live/test',
      '-c',
      'copy',
      path.join(tmp, 'switch.flv'),
    ],
    { windowsHide: true },
  )
  await click('Go live')
  await click('Other')
  await run(
    `let el=document.querySelector('input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'rtmp://127.0.0.1:19468/live');el.dispatchEvent(new Event('input',{bubbles:true}));{const k=document.querySelector('[name=secret]');if(k)k.value='test'}`,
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
  await delay(5000)
  for (const name of ['Cancel', 'B', 'A']) {
    await click('Switch screen')
    await pick(name)
    console.log(await run("document.querySelector('footer').innerText"))
    if (!(await run("document.querySelector('header .state').dataset.state.includes('Sending')")))
      throw Error('Stream stopped')
  }
  receiver.kill()
  await delay(500)
  receiver = spawn(
    require('ffmpeg-static'),
    [
      '-loglevel',
      'error',
      '-listen',
      '1',
      '-i',
      'rtmp://127.0.0.1:19468/live/test',
      '-c',
      'copy',
      path.join(tmp, 'reconnected.flv'),
    ],
    { windowsHide: true },
  )
  await delay(12000)
  console.log(await run("document.querySelector('footer').innerText"))
  await click('■ End stream')
  await delay(2500)
  if (fs.statSync(path.join(tmp, 'reconnected.flv')).size < 1000) throw Error('Recovery failed')
  if (fs.statSync(path.join(tmp, 'switch.flv')).size < 1000) throw Error('No output')
}
setTimeout(() => {
  receiver?.kill()
  app.exit(2)
}, 70000)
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
