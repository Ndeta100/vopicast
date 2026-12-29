// Chooses the graphics card Vopicast draws and encodes with. Many laptops have two, and Windows may
// hand out one that cannot encode video at all, such as an NVIDIA T500 beside an Intel chip that can.
const { app } = require('electron')
const { execFile, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const run = require('node:util').promisify(execFile)

const program = path.join(__dirname, '..', 'build', 'broadcaster.exe')
const makers = { '10de': 'NVIDIA', 8086: 'Intel', 1002: 'AMD', 5143: 'Qualcomm' }

function parseCards(text) {
  if (!/^cards-ok\s*$/m.test(text)) return null
  return [
    ...text.matchAll(/^card (\d+)\|(-?\d+,\d+)\|(\w+)\|([\d.]+)\|(\d+)\|([01])\|(.*?)\r?$/gm),
  ].map(([, index, luid, vendor, driver, memory, screen, name]) => ({
    index: +index,
    luid,
    maker: makers[vendor] || 'Other',
    driver,
    memory: +memory,
    screen: screen === '1',
    name: name.trim(),
  }))
}
// "works 1080 60 149|AMDh264Encoder": height, frames per second asked for, and the speed reached.
function parseProbe(text) {
  const found = text.match(/^works (\d+) (\d+) (\d+)\|(.*?)\r?$/m)
  return found ? { height: +found[1], fps: +found[2], speed: +found[3], encoder: found[4] } : null
}
// A card that can encode beats one that cannot. Otherwise Windows' own choice stays, because moving
// to another card costs a copy of every picture.
function choose(cards) {
  const first = cards.find(({ index }) => index === 0)
  if (!first || first.probe) return null
  return (
    [...cards].filter(({ probe }) => probe).sort((a, b) => b.probe.speed - a.probe.speed)[0] || null
  )
}
const signature = (cards) =>
  JSON.stringify(cards.map(({ name, driver, index }) => [index, name, driver]))

let chosen = '' // Its number, which changes each time Windows starts
let known = null
const options = { windowsHide: true, timeout: 5000, encoding: 'utf8' }

function probeSync(index) {
  try {
    return parseProbe(
      execFileSync(program, ['--probe', String(index)], { ...options, timeout: 8000 }),
    )
  } catch {
    return null
  }
}
// Before the window opens, because it cannot change cards afterwards. PCs with one card skip all of
// it, and others only do the slow part when a card or driver has changed.
function prepare(folder, log) {
  if (process.platform !== 'win32' || !fs.existsSync(program)) return
  const file = path.join(folder, 'graphics.json')
  try {
    const cards = parseCards(execFileSync(program, ['--cards'], options))
    known = cards
    if (!cards || cards.length < 2) return
    let saved
    try {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {}
    if (saved?.signature !== signature(cards) || !Array.isArray(saved.probes)) {
      const first = probeSync(0)
      // Windows' choice works, so the others do not matter.
      const others = first ? [] : cards.slice(1).map(({ index }) => probeSync(index))
      saved = { signature: signature(cards), probes: [first, ...others] }
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(file, JSON.stringify(saved))
    }
    cards.forEach((card, i) => (card.probe = saved.probes[i] || null))
    const better = choose(cards)
    if (!better) return
    chosen = better.luid
    app.commandLine.appendSwitch('use-adapter-luid', chosen)
    log?.write('Graphics', `Using ${better.name}, because ${cards[0].name} cannot encode video`)
  } catch (error) {
    log?.write('Graphics', 'Could not check: ' + error.message)
  }
}
// Everything again from the start, for the readiness check.
async function inspect() {
  if (process.platform !== 'win32' || !fs.existsSync(program)) return null
  const cards = await run(program, ['--cards'], options)
    .then(({ stdout }) => parseCards(stdout))
    .catch(() => null)
  if (!cards) return null
  // One after the other, so they do not slow each other down.
  for (const card of cards)
    card.probe = await run(program, ['--probe', String(card.index)], { ...options, timeout: 12000 })
      .then(({ stdout }) => parseProbe(stdout))
      .catch(() => null)
  return cards.map((card) => ({
    ...card,
    used: chosen ? card.luid === chosen : card.index === 0,
  }))
}
module.exports = {
  prepare,
  inspect,
  choose,
  parseCards,
  parseProbe,
  current: () => chosen,
  names: () => known?.map(({ name }) => name) || null,
}
