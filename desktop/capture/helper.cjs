const { screen, sharedTexture } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const createSound = require('./sound.cjs')
const shared = require('./shared.cjs')
const { displayOf, placeOf } = require('./displays.cjs')
const graphics = require('../graphics.cjs')

const program = path.join(__dirname, '..', '..', 'build', 'screen-helper.exe')

// Runs the small Windows program that converts HDR pictures and notices games closing.
// Without it, or if it fails, the ordinary capture simply stays.
module.exports = function createHelper(win, bridge) {
  const contents = win.webContents
  let source = null,
    current = null,
    runs = 0
  const sound = createSound(program, bridge)
  const tell = (run, kind, detail) => bridge.send('capture:helper', { run, kind, detail })

  function stop(run) {
    if (!current || (run && current.run !== run)) return
    const old = current
    current = null
    old.child.stdin.end()
    old.release()
  }

  function start(fps, run, tries = 0) {
    const place = placeOf(source)
    if (!place) return tell(run, 'closed', 'unplugged')
    const child = spawn(program, [...place, String(fps), String(process.pid)], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      // The same card as the window, because a picture cannot be shared between two.
      env: { ...process.env, VOPICAST_CARD: graphics.current() },
    })
    let open = false,
      last,
      rest = '',
      textures = [],
      converting = false
    const mine = () => current?.child === child
    const release = () => {
      textures.forEach((texture) => texture.release())
      textures = []
    }
    current = { run, child, release }

    // The pictures stay on the graphics card. Vopicast only receives keys to five of them.
    async function openPictures([width, height, ...keys]) {
      open = false
      last = undefined
      release()
      const codedSize = { width: +width, height: +height }
      const batch = []
      textures = batch
      for (const [slot, key] of keys.entries()) {
        const ntHandle = Buffer.alloc(8)
        ntHandle.writeBigInt64LE(BigInt(key))
        const texture = sharedTexture.importSharedTexture({
          textureInfo: { pixelFormat: 'bgra', codedSize, handle: { ntHandle } },
        })
        batch.push(texture)
        await sharedTexture.sendSharedTexture(
          { frame: contents.mainFrame, importedSharedTexture: texture },
          slot,
        )
        // Stopped, or the window changed size again while this was going on.
        if (!mine() || textures !== batch) return
      }
      child.stdin.write('opened ' + keys.join(' ') + '\n')
      open = converting = true
      if (last !== undefined) bridge.send('capture:frame', last)
    }
    function hear(line) {
      const [kind, ...detail] = line.trim().split(' ')
      if (kind === 'frame') {
        last = +detail[0]
        if (open) bridge.send('capture:frame', last)
      } else if (kind === 'ready') openPictures(detail).catch(() => child.kill())
      else if (kind === 'app') sound.aim({ id: +detail[0], name: source?.name })
      else if (kind === 'game') {
        const [state, id, ...title] = detail
        // Away means its window is gone, and a new one may follow. Its sound can go on.
        if (state !== 'away')
          sound.aim(state === 'open' ? { id: +id, name: title.join(' ') } : null)
        tell(run, kind, state)
      } else if (kind) tell(run, kind, detail.join(' '))
    }
    child.stdin.on('error', () => {})
    child.stdout.on('data', (data) => {
      if (!mine()) return
      const lines = (rest + data).split('\n')
      rest = lines.pop()
      lines.forEach(hear)
    })
    child.once('error', () => child.emit('close', 1))
    // Close comes after its last words. Exit can come before them.
    child.once('close', (code) => {
      if (!mine()) return
      current = null
      release()
      if (code === 0) return
      // A driver update or reset can end it. Start again before anyone has to act.
      if (converting && tries < 3) setTimeout(() => runs === run && start(fps, run, tries + 1), 300)
      else tell(run, converting ? 'closed' : 'sdr')
    })
  }

  bridge.handle('capture:follow', (fps) => {
    stop()
    sound.stop()
    if (!source || process.platform !== 'win32' || !fs.existsSync(program)) return 0
    if (!placeOf(source)) return 0
    start(Number(fps) === 60 ? 60 : 30, ++runs)
    return runs
  })
  bridge.on('capture:leave', (run) => {
    if (run === runs) {
      runs++
      sound.stop()
    }
    stop(run)
  })
  bridge.on('capture:fps', (fps) => current?.child.stdin.write(`fps ${Number(fps) || 30}\n`))
  // The shared monitor was unplugged or switched off. With only one there is nothing else to show,
  // and it is back when someone switches it on, so its stream goes on.
  let count = screen.getAllDisplays().length
  const counted = () => (count = screen.getAllDisplays().length)
  function unplugged(_, { id }) {
    const several = count > 1
    counted()
    const lost = source
    if (!several || lost?.display_id !== String(id)) return
    // Changing the arrangement in Windows takes monitors away for a moment.
    setTimeout(() => {
      if (source !== lost || displayOf(lost)) return
      stop()
      tell(runs, 'closed', 'unplugged')
    }, 3000)
  }
  screen.on('display-added', counted)
  screen.on('display-removed', unplugged)
  const silence = () => {
    stop()
    sound.stop()
  }
  contents.on('render-process-gone', silence)
  contents.on('did-start-navigation', (event) => {
    if (event.isMainFrame && !event.isSameDocument) silence()
  })
  win.on('closed', () => {
    screen.off('display-added', counted)
    screen.off('display-removed', unplugged)
    silence()
  })
  return {
    shared(video) {
      source = video
      shared.source = video
    },
  }
}
