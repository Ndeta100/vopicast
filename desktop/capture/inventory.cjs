const path = require('node:path')
const run = require('node:util').promisify(require('node:child_process').execFile)
const helper = path.join(__dirname, '..', '..', 'build', 'inventory.exe')

function parse(stdout) {
  const lines = stdout.split(/\r?\n/)
  const names = (marker, prefix) =>
    lines.includes(marker)
      ? lines.filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length))
      : null
  return { graphics: names('graphics-ok', 'gpu '), inputs: names('inputs-ok', 'input ') }
}

let pending
function snapshot() {
  pending ??= run(helper, [], { windowsHide: true, timeout: 5000, maxBuffer: 65536 })
    .then(({ stdout }) => parse(stdout))
    .catch(() => null)
    .finally(() => {
      pending = null
    })
  return pending
}
function bindInventory(win, bridge) {
  bridge.handle('capture:inventory', snapshot)
}
module.exports = { bindInventory, parse, snapshot }
