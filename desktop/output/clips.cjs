const { app, shell } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const ffmpeg = require('ffmpeg-static')
const { flags } = require('./hardware.cjs')
const hardware = require('./hardware.cjs')
const { uprightArgs } = require('./upright.cjs')

const SHOWN = 24
const ours = (name) => /^Vopicast-clip-[\w-]+\.mp4$/.test(name)

// Quietly in the background, so making a clip never costs the game its smoothness.
function run(argv, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      ['-nostdin', '-loglevel', 'error', '-y', ...argv].slice(input ? 1 : 0),
      {
        windowsHide: true,
        stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'],
      },
    )
    try {
      os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL)
    } catch {}
    let said = ''
    const timer = setTimeout(() => child.kill(), 180000)
    child.stderr.on('data', (data) => (said = (said + data).slice(-600)))
    child.once('error', reject)
    child.once('close', (code) => {
      clearTimeout(timer)
      code ? reject(Error('Clip ' + code + ' ' + said)) : resolve()
    })
    if (!input) return
    child.stdin.on('error', () => {})
    for (const part of input) child.stdin.write(part)
    child.stdin.end()
  })
}

module.exports = function bindClips(win, bridge, log) {
  const folder = () => path.join(app.getPath('videos'), 'Vopicast', 'Clips')
  const notes = () => path.join(app.getPath('userData'), 'clips')
  const place = (name) => {
    if (!ours(name)) throw Error('Not a clip')
    return path.join(folder(), name)
  }
  const note = (name, kind) => path.join(notes(), name + kind)
  const handle = (name, fn) => bridge.handle('clips:' + name, fn)
  const changed = () => bridge.send('clips:changed')
  let parts = [],
    size = 0,
    queue = Promise.resolve()
  const making = new Set()

  async function describe(name, { mtimeMs, size }) {
    const facts = await fs
      .readFile(note(name, '.json'), 'utf8')
      .then(JSON.parse)
      .catch(() => ({}))
    const picture = await fs.readFile(note(name, '.jpg')).catch(() => null)
    return {
      name,
      at: mtimeMs,
      size,
      seconds: facts.seconds || 0,
      tall: !!facts.tall,
      upright: !!facts.upright,
      making: making.has(name),
      picture: picture ? 'data:image/jpeg;base64,' + picture.toString('base64') : '',
    }
  }
  async function picture(name) {
    const look = ['-ss', '1', '-i', place(name), '-frames:v', '1', '-vf', 'scale=-2:240']
    await run([...look, note(name, '.jpg')]).catch(() => {})
  }
  const write = (name, facts) => fs.writeFile(note(name, '.json'), JSON.stringify(facts))

  handle('list', async () => {
    const names = (await fs.readdir(folder()).catch(() => [])).filter(ours)
    const found = await Promise.all(
      names.map((name) =>
        fs.stat(place(name)).then(
          (facts) => [name, facts],
          () => null,
        ),
      ),
    )
    const newest = found.filter(Boolean).sort((a, b) => b[1].mtimeMs - a[1].mtimeMs)
    return Promise.all(newest.slice(0, SHOWN).map((item) => describe(...item)))
  })
  handle('add', (chunk) => {
    if (!(chunk instanceof ArrayBuffer) || size + chunk.byteLength > 4e8) return false
    parts.push(Buffer.from(chunk))
    size += chunk.byteLength
    return true
  })
  handle('save', async ({ seconds, tall, quality, camera, upright }) => {
    const input = parts
    parts = []
    size = 0
    if (!input.length) return { ok: false }
    const now = new Date()
    const local = new Date(now - now.getTimezoneOffset() * 60000)
    const stamp = local.toISOString().slice(0, 23).replace('T', '-').replace('.', '-')
    const name = `Vopicast-clip-${stamp.replaceAll(':', '')}.mp4`
    const file = place(name)
    try {
      await fs.mkdir(folder(), { recursive: true })
      await fs.mkdir(notes(), { recursive: true })
      const pack = ['-f', 'flv', '-i', 'pipe:0', '-c', 'copy', '-movflags', '+faststart']
      await run([...pack, '-f', 'mp4', file + '.part'], input)
      await fs.rename(file + '.part', file)
      const facts = { seconds: Math.round(+seconds) || 0, tall: !!tall, quality, camera }
      await write(name, facts)
      await picture(name)
    } catch (error) {
      log.write('Clip failed', error.message)
      await fs.rm(file + '.part', { force: true }).catch(() => {})
      return { ok: false }
    }
    changed()
    if (upright && !tall) makeUpright(name)
    return { ok: true, name }
  })

  // One at a time: the camera on top and the middle of the game below it, for phones.
  function makeUpright(name) {
    if (making.has(name)) return
    making.add(name)
    changed()
    queue = queue.then(async () => {
      const made = name.replace('.mp4', '-upright.mp4')
      try {
        const facts = JSON.parse(await fs.readFile(note(name, '.json'), 'utf8').catch(() => '{}'))
        const codec = await hardware.select('1080p30')
        const build = (use) =>
          run([
            ...uprightArgs(place(name), facts.camera),
            ...flags(use, facts.quality === '1080p60' ? '1080p60' : '1080p30'),
            ...['-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', place(made) + '.part'],
          ])
        await build(codec).catch((error) => {
          if (codec === 'libx264') throw error
          return build('libx264')
        })
        await fs.rename(place(made) + '.part', place(made))
        await write(made, { seconds: facts.seconds, tall: true })
        await write(name, { ...facts, upright: true })
        await picture(made)
      } catch (error) {
        log.write('Upright clip failed', error.message)
        await fs.rm(place(made) + '.part', { force: true }).catch(() => {})
        bridge.send('clips:failed')
      } finally {
        making.delete(name)
        changed()
      }
    })
  }
  handle('upright', (name) => ours(name) && makeUpright(name))
  handle('play', (name) => shell.openPath(place(name)))
  handle('show', async (name) => {
    if (name) return shell.showItemInFolder(place(name))
    await fs.mkdir(folder(), { recursive: true })
    return shell.openPath(folder())
  })
  // To the recycle bin, so a wrong press can be undone in Windows.
  handle('remove', async (name) => {
    await shell.trashItem(place(name))
    for (const kind of ['.json', '.jpg']) await fs.rm(note(name, kind), { force: true })
    changed()
  })
}
