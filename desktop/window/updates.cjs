const { app, shell } = require('electron')
const { version } = require('../../package.json')

const LATEST = 'https://api.github.com/repos/Ndeta100/vopicast/releases/latest'

// True when a version such as 0.10.0 is newer than 0.9.2.
function newer(next, current) {
  const parts = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number)
  const [a, b] = [parts(next), parts(current)]
  if (!a || !b) return false
  const i = a.findIndex((part, at) => part !== b[at])
  return i >= 0 && a[i] > b[i]
}

// Asks GitHub for the newest version. Nothing about the person or the PC is sent.
async function findUpdate(current, get = fetch) {
  try {
    const answer = await get(LATEST, {
      headers: { 'User-Agent': 'Vopicast', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10000),
    })
    if (!answer.ok) return null
    const { tag_name: tag } = await answer.json()
    return newer(tag, current) ? tag.replace('v', '') : null
  } catch {
    return null
  }
}

function bindUpdates(win, bridge, log) {
  bridge.handle('studio:about', () => ({ version }))
  bridge.handle('studio:log', () => {
    log.write('Log opened', `Vopicast ${version}`)
    shell.showItemInFolder(log.file)
  })
  // The Microsoft Store updates its own copy.
  bridge.handle('studio:update', () =>
    app.isPackaged && !process.windowsStore ? findUpdate(version) : null,
  )
}
module.exports = { bindUpdates, findUpdate, newer }
