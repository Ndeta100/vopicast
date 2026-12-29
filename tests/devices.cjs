// Opens the REAL camera and microphone for a few seconds. No recording or network output.
// It only runs when asked for by name: set REAL_DEVICES=yes.
if (process.env.REAL_DEVICES !== 'yes') {
  console.log('Skipped, because it opens the real camera and microphone. Set REAL_DEVICES=yes.')
  process.exit(0)
}
const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'vopicast-device-test-')))
require('../desktop/main.cjs')
const delay = (n) => new Promise((resolve) => setTimeout(resolve, n))
async function check() {
  await app.whenReady()
  await delay(1800)
  const web = BrowserWindow.getAllWindows()[0].webContents
  const run = (s) => web.executeJavaScript(s, true)
  await run("document.querySelector('[aria-label=Settings]').click()")
  await delay(300)
  await run(
    "window.check=[...document.querySelectorAll('.check')].find(c=>c.innerText.includes('Test camera and mic'));check.scrollIntoView();check.querySelector('button').click()",
  )
  await delay(600)
  for (let i = 0; i < 38; i++) {
    const result = await run(
      "check.querySelector('button').disabled?'':check.querySelector('p').innerText",
    )
    if (result) {
      console.log(result)
      app.exit(result.includes('frames ·') && result.includes('Mic detected') ? 0 : 1)
      return
    }
    await delay(500)
  }
  app.exit(2)
}
check().catch((e) => {
  console.error(e.message)
  app.exit(1)
})
