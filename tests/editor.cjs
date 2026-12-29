// Make a scene by hand, change it, show it, keep it after a restart, and delete it.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, delay, tmp } = require('./studio.cjs')('editor')

start(async () => {
  console.log(tmp)
  const studio = BrowserWindow.getAllWindows()[0]
  const shot = async (name) =>
    fs.writeFileSync(
      path.join(tmp, name + '.png'),
      (await studio.webContents.capturePage()).toPNG(),
    )
  const type = (label, value) =>
    run(
      `{const el=document.querySelector('[aria-label=${JSON.stringify(label)}]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
    )
  const saved = async () => JSON.parse(await run(`localStorage.getItem('camera')`)).custom
  const box = (selector) =>
    run(
      `(({left,top,width,height})=>({left,top,width,height}))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    )
  async function drag(from, to) {
    const send = (kind, { x, y }) =>
      studio.webContents.sendInputEvent({
        ...{ type: kind, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 },
        // A real mouse reports its button as held while it moves.
        ...(kind === 'mouseMove' ? { modifiers: ['leftButtonDown'] } : {}),
      })
    send('mouseDown', from)
    for (let i = 1; i <= 8; i++) {
      send('mouseMove', {
        x: from.x + ((to.x - from.x) * i) / 8,
        y: from.y + ((to.y - from.y) * i) / 8,
      })
      await delay(16)
    }
    send('mouseUp', to)
    await delay(200)
  }

  await click('Camera · Off')
  await click('New scene')
  await delay(500)
  await shot('1-new')
  await type('Scene name', 'My big scene')
  await click('Empty')
  await click('Add Camera')
  await click('Add Text')
  await type('Words', 'Hello viewers')
  await click('Color #ff9e56')
  const stage = await box('.canvas')
  const text = await box('.piece[aria-pressed=true]')
  const middle = { x: text.left + text.width / 2, y: text.top + text.height / 2 }
  await drag(middle, { x: middle.x, y: stage.top + stage.height * 0.85 })
  const corner = await box('.corner')
  await drag(
    { x: corner.left + 9, y: corner.top + 9 },
    { x: stage.left + stage.width * 0.9, y: corner.top + 9 },
  )
  await shot('2-arranged')
  await click('Save scene')
  await delay(500)
  await shot('3-showing')
  const [scene] = await saved()
  const words = scene.pieces.find(({ kind }) => kind === 'text')
  assert.equal(scene.name, 'My big scene')
  assert.equal(words.text, 'Hello viewers')
  assert.equal(words.color, '#ff9e56')
  assert(words.y > 70, 'Dragging should move the text down, it is at ' + words.y)
  assert(
    Math.abs(words.x + words.w - 90) < 3,
    'The corner should resize it: ' + JSON.stringify(words),
  )
  const chosen = () =>
    run("document.querySelector('.scenes [aria-pressed=true]')?.getAttribute('aria-label')")
  assert.equal(await chosen(), 'My big scene', 'A new scene shows right away when not live')

  await click('Edit scene')
  // The window for title cards has buttons with the same names.
  await run(
    `[...document.querySelectorAll('.editor .chips button')].find((b) => b.innerText.trim() === 'Iris').click();0`,
  )
  await click('Save scene')
  assert.equal((await saved())[0].background, 'Iris')
  assert.equal((await saved()).length, 1)
  await click('Chatting')
  assert.equal(await chosen(), 'My big scene', 'Own scenes belong to every kind of stream')
  await click('New scene')
  await delay(300)
  await click('Save scene')
  assert.equal((await saved()).length, 2)
  await delay(500)
  await shot('4-two')

  await click('Edit scene')
  await click('Ask the assistant instead')
  assert.equal(
    await run("document.querySelector('[aria-selected=true]').id"),
    'tab-assistant',
    'The assistant should open',
  )
  await click('Edit scene')
  await click('Delete scene')
  assert.equal((await saved()).length, 2, 'One press must not delete')
  await click('Press again to delete')
  assert.equal((await saved()).length, 1)

  studio.webContents.reload()
  await delay(2000)
  assert(
    await run(`!!document.querySelector('[aria-label="My big scene"]')`),
    'Scene was forgotten',
  )
  console.log('Editor passed')
})
