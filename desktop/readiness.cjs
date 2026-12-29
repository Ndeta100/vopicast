// Facts about this PC for the readiness check. Nothing leaves the PC, except the upload test, which
// only runs when someone presses its button.
const { app, net, powerMonitor } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const graphics = require('./graphics.cjs')
const hardware = require('./output/hardware.cjs')

const UPLOAD = 'https://speed.cloudflare.com/__up'

async function space() {
  // The folder may not exist before the first recording, so look at the nearest one that does.
  let folder = path.join(app.getPath('videos'), 'Vopicast')
  while (!fs.existsSync(folder) && path.dirname(folder) !== folder) folder = path.dirname(folder)
  const { bavail, bsize } = await fs.promises.statfs(folder)
  return bavail * bsize
}
// How busy the processor is with everything else, over one second.
async function load() {
  const read = () =>
    os
      .cpus()
      .reduce(
        ([idle, all], { times }) => [
          idle + times.idle,
          all + Object.values(times).reduce((a, b) => a + b),
        ],
        [0, 0],
      )
  const [idle, all] = read()
  await new Promise((resolve) => setTimeout(resolve, 1000))
  const [idle2, all2] = read()
  return all2 > all ? 1 - (idle2 - idle) / (all2 - all) : 0
}
async function check(quality) {
  // First, because the encoder tests below keep the processor busy.
  const busy = await load().catch(() => null)
  const [disk, cards] = await Promise.all([space().catch(() => null), graphics.inspect()])
  const encoders = await hardware.check(quality, 'auto').catch(() => [])
  return {
    busy,
    cores: os.cpus().length,
    processor: os.cpus()[0]?.model.trim() || '',
    memory: { free: os.freemem(), total: os.totalmem() },
    disk,
    battery: powerMonitor.isOnBatteryPower(),
    cards: cards?.map((card) => ({
      ...card,
      without: card.maker === 'NVIDIA' && hardware.WITHOUT_ENCODER.test(card.name),
    })),
    encoders,
  }
}
// Sends random bytes for about four seconds, more at a time while the line can take it.
async function uploadSpeed(send = (body) => net.fetch(UPLOAD, { method: 'POST', body })) {
  const began = Date.now()
  let size = 250000,
    best = 0
  try {
    while (Date.now() - began < 4000) {
      const body = require('node:crypto').randomBytes(size)
      const from = performance.now()
      const answer = await send(body)
      await answer.arrayBuffer()
      if (!answer.ok) return null
      const seconds = (performance.now() - from) / 1000
      best = Math.max(best, (size * 8) / seconds / 1e6)
      if (seconds < 1) size = Math.min(size * 2, 8e6)
    }
    return best
  } catch {
    return best || null
  }
}
function bindReadiness(win, bridge) {
  let running
  const qualities = ['720p30', '1080p30', '1080p60']
  bridge.handle('readiness:check', (quality) => {
    running ??= check(qualities.includes(quality) ? quality : '1080p30').finally(
      () => (running = null),
    )
    return running
  })
  bridge.handle('readiness:upload', () => uploadSpeed())
}
module.exports = { bindReadiness, uploadSpeed }
