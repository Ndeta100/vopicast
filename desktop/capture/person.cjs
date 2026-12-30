const fs = require('node:fs/promises')
const path = require('node:path')

// The program and the model that find people in the camera picture. They are read from this PC when
// someone hides their background, and never fetched from anywhere.
const read = (name) => fs.readFile(path.join(__dirname, '..', '..', 'build', name))
async function files() {
  const [code, wasm, model] = await Promise.all([
    read('person.js'),
    read('person.wasm'),
    read('person.onnx'),
  ])
  return { code: code.toString('utf8'), wasm, model }
}
function bindPerson(win, bridge) {
  bridge.handle('camera:person', () => files().catch(() => null))
}
module.exports = { bindPerson, files }
