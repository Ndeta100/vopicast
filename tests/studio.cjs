// Shared helpers for tests that drive the real window with generated media.
const { app, dialog } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const ffmpeg = require('ffmpeg-static')
const delay = (n) => new Promise((resolve) => setTimeout(resolve, n))
module.exports = function studio(name, limit = 60000) {
  const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'vopicast-' + name + '-'))
  const cleanup = []
  app.setPath('userData', tmp)
  // Animations are part of what is tested, also on a PC that has them switched off.
  app.commandLine.appendSwitch('force-prefers-no-reduced-motion')
  app.setPath('videos', tmp)
  // A window that nobody can see must still be drawn.
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  dialog.showSaveDialog = async () => ({ filePath: path.join(tmp, 'sample.mp4') })
  // Tests may open more windows, so remember the studio itself.
  let studioWindow
  app.once('browser-window-created', (_, win) => {
    studioWindow = win
    // Do not take the keyboard from whoever is using this PC.
    // Nor their screen: the window is see-through, unless someone wants to watch the test.
    if (process.env.VOPICAST_WATCH) win.show = win.showInactive
    else {
      win.setOpacity(0)
      win.setIgnoreMouseEvents(true)
      win.setSkipTaskbar(true)
      win.show = win.showInactive
      const restore = win.restore.bind(win)
      win.restore = () => {
        restore()
        win.setOpacity(0)
      }
    }
  })
  const run = (s) => studioWindow.webContents.executeJavaScript(s, true)
  require('../desktop/main.cjs')
  const finish = (code) => {
    cleanup.forEach((fn) => fn())
    app.exit(code)
  }
  setTimeout(() => finish(2), limit)
  const state = () => run("document.querySelector('header .state').dataset.state")
  const helpers = {
    tmp,
    run,
    state,
    delay,
    async click(label) {
      const found = await run(
        `(()=>{const b=[...document.querySelectorAll('button')].find(b=>!b.disabled&&(b.getAttribute('aria-label')||b.innerText.trim())===${JSON.stringify(label)});b?.click();return !!b})()`,
      )
      if (!found) {
        const there = await run(
          "[...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.innerText.trim()) + (b.disabled ? ' (off)' : '')).join(' | ')",
        )
        throw Error(`Missing button ${label}. The window has: ${there}`)
      }
      await delay(400)
    },
    async waitFor(text) {
      for (let i = 0; i < 100; i++) {
        if ((await state()).includes(text)) return
        await delay(200)
      }
      throw Error('Timed out waiting for ' + text + ', saw ' + (await state()))
    },
    receive(address, file) {
      const child = spawn(
        ffmpeg,
        ['-loglevel', 'error', '-listen', '1', '-i', address, '-c', 'copy', path.join(tmp, file)],
        { windowsHide: true },
      )
      cleanup.push(() => child.kill())
    },
    async goLive(server) {
      await helpers.click('Go live')
      await helpers.click('Other')
      await run(
        `{const el=document.querySelector('input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'${server}');el.dispatchEvent(new Event('input',{bubbles:true}));{const k=document.querySelector('[name=secret]');if(k)k.value='test'}}`,
      )
      await helpers.click('Start stream')
    },
    decode(file, ...flags) {
      return new Promise((resolve, reject) => {
        const child = spawn(ffmpeg, ['-v', 'error', '-i', file, ...flags, '-'], {
          windowsHide: true,
        })
        const out = []
        child.stdout.on('data', (d) => out.push(d))
        child.stderr.on('data', (d) => console.error(d.toString()))
        child.once('close', (code) =>
          code ? reject(Error('decode')) : resolve(Buffer.concat(out)),
        )
      })
    },
  }
  return {
    ...helpers,
    start(test) {
      app
        .whenReady()
        .then(() => delay(2000))
        .then(test)
        .then(() => finish(0))
        .catch((e) => {
          console.error(e)
          finish(1)
        })
    },
  }
}
