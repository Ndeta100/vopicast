// Opens the packaged app, not the source code, and checks that its window works.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const folder = path.resolve(process.argv[2] || 'dist/win-unpacked')
const inside = path.join(folder, 'resources', 'app')
const version = (file) => JSON.parse(readFileSync(file, 'utf8')).version
assert.equal(
  version(path.join(inside, 'package.json')),
  version(path.join(import.meta.dirname, '../package.json')),
  'Stale package version',
)
for (const file of [
  'node_modules/ffmpeg-static/ffmpeg.exe',
  'build/screen-helper.exe',
  'build/inventory.exe',
  'build/wasapi.exe',
  'build/broadcaster.exe',
  'build/Vopicast.mcpb',
  'build/person.js',
  'build/person.wasm',
  'build/person.onnx',
])
  assert(existsSync(path.join(inside, file)), file + ' is missing')
// The helpers have to start without anything else installed.
const cards = execFileSync(path.join(inside, 'build/broadcaster.exe'), ['--cards'], {
  encoding: 'utf8',
  timeout: 20000,
})
assert(cards.includes('cards-ok'), 'The broadcaster did not start')
console.log(cards.trim())
console.log('Libraries inside:', readdirSync(path.join(inside, 'node_modules')).join(', '))

const port = 9471
const profile = mkdtempSync(path.join(os.tmpdir(), 'vopicast-packaged-'))
const app = spawn(
  path.join(folder, 'Vopicast.exe'),
  ['--remote-debugging-port=' + port, '--user-data-dir=' + profile],
  { stdio: 'ignore' },
)
const wait = (n) => new Promise((resolve) => setTimeout(resolve, n))
try {
  let page
  for (let i = 0; i < 100 && !page; i++) {
    await wait(300)
    const list = await fetch(`http://127.0.0.1:${port}/json`)
      .then((answer) => answer.json())
      .catch(() => [])
    page = list.find(({ type, url }) => type === 'page' && url.includes('Vopicast.html'))
  }
  assert(page, 'The window did not open')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => (socket.onopen = resolve))
  const run = (expression) =>
    new Promise((resolve) => {
      socket.onmessage = ({ data }) => resolve(JSON.parse(data).result.result.value)
      socket.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true, userGesture: true },
        }),
      )
    })
  await wait(2000)
  const press = (name) =>
    run(
      `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()===${JSON.stringify(name)});b?.click();return !!b})()`,
    )
  assert(await press('Go live'), 'Go live is missing')
  await wait(500)
  assert.equal(await run("document.querySelector('dialog.stream').open"), true)
  console.log('The packaged app opens and works')
} finally {
  app.kill()
}
process.exit(0)
