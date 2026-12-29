// Stream wide to one platform and upright to another at once, save a clip on the way, and check both.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, delay, tmp, receive, waitFor, decode, state } = require('./studio.cjs')(
  'together',
  85000,
)

start(async () => {
  console.log(tmp)
  const studio = BrowserWindow.getAllWindows()[0]
  const shot = async (name) =>
    fs.writeFileSync(
      path.join(tmp, name + '.png'),
      (await studio.webContents.capturePage()).toPNG(),
    )
  const type = (selector, value, at = 0) =>
    run(
      `{const el=document.querySelectorAll(${JSON.stringify(selector)})[${at}];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
    )
  const text = (selector) => run(`document.querySelector(${JSON.stringify(selector)})?.innerText`)
  async function until(what, check, tries = 80) {
    for (let i = 0; i < tries; i++) {
      if (await check()) return
      await delay(200)
    }
    await shot('stuck')
    throw Error('Timed out waiting for ' + what)
  }
  await run(
    `window.pick=(label,file)=>{const box=new DataTransfer();box.items.add(file);const el=document.querySelector('[aria-label="'+label+'"]');el.files=box.files;el.dispatchEvent(new Event('change',{bubbles:true}))};0`,
  )
  await click('Camera · Off')
  await delay(500)

  // A pure magenta picture in a scene of one's own.
  await click('New scene')
  await run(
    `new Promise(done=>{const c=document.createElement('canvas');c.width=c.height=400;const g=c.getContext('2d');g.fillStyle='#ff00ff';g.fillRect(0,0,400,400);c.toBlob(b=>{pick('Choose picture',new File([b],'Banner.png',{type:'image/png'}));done(1)})})`,
  )
  await until('the picture', () => run(`!!document.querySelector('.piece[aria-label="Picture"]')`))
  await delay(300)
  await shot('1-editor')
  await click('Save scene')
  await shot('2-scene')

  receive('rtmp://127.0.0.1:19471/wide/one', 'wide.flv')
  receive('rtmp://127.0.0.1:19472/tall/two', 'tall.flv')
  await delay(700)
  await click('Go live')
  await click('Other')
  await type('.stream input[type=url]', 'rtmp://127.0.0.1:19471/wide')
  await run(`document.querySelector('[name=secret]').value='one';0`)
  await click('Stream to a second platform too')
  assert.match(await text('.also h3'), /TikTok/)
  await type('.stream input[type=url]', 'rtmp://127.0.0.1:19472/tall', 1)
  await run(`document.querySelector('[name=secret2]').value='two';0`)
  await delay(400)
  await shot('3-two-platforms')
  await click('Start stream')
  await waitFor('Sending')
  await until('both', async () => /Other and TikTok/.test(await text('footer')))
  await delay(4500)
  await shot('4-live')
  await until('a clip to be ready', () =>
    run(`!document.querySelector('[aria-label="Save clip"]').disabled`),
  )
  await click('Save clip')
  await until('the clip', async () => /Saved the last/.test(await text('.toast')))
  await until('the upright copy', () =>
    fs.readdirSync(path.join(tmp, 'Vopicast', 'Clips')).some((name) => /upright\.mp4$/.test(name)),
  )
  await click('Show my clips')
  await delay(900)
  await shot('5-clips')
  await click('Close clips')
  await click('■ End stream')
  await until('the end', async () => (await state()) === 'Preview')
  await delay(800)

  const look = async (file, w, h, seconds = '') => {
    const raw = await decode(
      file,
      ...(seconds ? ['-t', seconds] : []),
      ...['-an', '-vf', `scale=iw/20:ih/20`, '-f', 'rawvideo', '-pix_fmt', 'rgb24'],
    )
    const size = w * h * 3
    assert.equal(raw.length % size, 0, path.basename(file) + ' has the right shape')
    const count = raw.length / size
    assert(count > 60, `${path.basename(file)} has ${count} pictures`)
    const at = (count - 10) * size + (Math.floor(h / 2) * w + Math.floor(w / 2)) * 3
    return { count, middle: [...raw.subarray(at, at + 3)] }
  }
  const magenta = ([r, g, b]) => r > 180 && g < 90 && b > 180
  const wide = await look(path.join(tmp, 'wide.flv'), 96, 54)
  const tall = await look(path.join(tmp, 'tall.flv'), 54, 96)
  console.log('wide', wide, 'tall', tall)
  assert(magenta(wide.middle), 'The picture of the scene is in the stream')
  assert(!magenta(tall.middle), 'The upright platform shows the main scene instead')
  const folder = path.join(tmp, 'Vopicast', 'Clips')
  for (const name of fs.readdirSync(folder)) {
    const upright = /upright/.test(name)
    const { count } = await look(path.join(folder, name), upright ? 54 : 96, upright ? 96 : 54)
    const sound = await decode(path.join(folder, name), '-vn', '-ac', '1', '-f', 's16le')
    console.log(name, count, 'pictures', (sound.length / 96000).toFixed(1), 'seconds of sound')
    assert(sound.length > 96000 * 2, 'The clip has its sound')
  }
  console.log('Two platforms and a clip passed')
})
