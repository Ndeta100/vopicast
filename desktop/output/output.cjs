const { app, dialog, powerSaveBlocker, safeStorage, shell } = require('electron')
const path = require('node:path')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const ffmpeg = require('ffmpeg-static')
const { args, recordArgs, indexRecording } = require('./encoder.cjs')
const hardware = require('./hardware.cjs')
const bindClips = require('./clips.cjs')
const createVault = require('../accounts/destination.cjs')
const bindTwitch = require('../accounts/twitch-window.cjs')
const bindYoutube = require('../accounts/youtube-window.cjs')

// Where each platform shows the stream key and the incoming picture.
const PAGES = {
  twitch: 'https://dashboard.twitch.tv/settings/stream',
  youtube: 'https://www.youtube.com/live_dashboard',
  facebook: 'https://www.facebook.com/live/producer',
  tiktok: 'https://livecenter.tiktok.com/producer',
  'youtube-terms': 'https://www.youtube.com/t/terms',
  'google-privacy': 'https://policies.google.com/privacy',
  source: 'https://github.com/Ndeta100/vopicast',
  report: 'https://github.com/Ndeta100/vopicast/issues/new/choose',
  download: 'https://github.com/Ndeta100/vopicast/releases/latest',
  streambeats: 'https://www.streambeats.com/',
  'audio-library': 'https://www.youtube.com/audiolibrary',
  'google-access': 'https://myaccount.google.com/permissions',
}

module.exports = function bindOutput(win, bridge, log) {
  const contents = win.webContents
  // Every output is independent, so an outage at one platform cannot damage the others.
  const jobs = { live: null, live2: null, record: null }
  const isLive = () => !!(jobs.live || jobs.live2)
  const starting = new Set()
  let closing = ''
  const busy = () => isLive() || !!jobs.record
  const handle = (name, fn) => bridge.handle('output:' + name, fn)
  const status = (value) => bridge.send('output:status', value)
  function fail(job, reason = 'Encoder disconnected') {
    if (job !== jobs[job.kind] || job.failed) return
    console.warn('Vopicast output failed', reason)
    log.write('Output failed', `${job.kind}: ${reason}`)
    job.failed = true
    job.child?.kill()
    job.stream.destroy()
    status({ type: 'failed', kind: job.kind, reason })
  }
  const youtube = bindYoutube(win, bridge)
  const twitch = bindTwitch(win, bridge)
  bindClips(win, bridge, log)
  const vault = createVault(app.getPath('userData'), safeStorage)
  handle('page', (id) => Object.hasOwn(PAGES, id) && shell.openExternal(PAGES[id]))
  handle('servers', () => vault.servers())
  handle('save', (data) => vault.save(data))
  handle('forget', (server) => vault.clear(server))
  handle('start', async (options) => {
    const kind = options.live ? (options.second ? 'live2' : 'live') : 'record'
    if (jobs[kind] || starting.has(kind) || closing)
      return { ok: false, note: 'Vopicast is still busy. Try again in a moment.' }
    starting.add(kind)
    try {
      return await open(kind, options)
    } finally {
      starting.delete(kind)
    }
  })
  async function open(kind, options) {
    const job = { kind }
    if (options.live) {
      const codec = options.encoded
        ? 'copy'
        : await hardware.select(options.quality, options.encoder)
      let argv
      try {
        argv = args(
          options.youtube
            ? { ...options, ...youtube.destination() }
            : options.twitch
              ? { ...options, ...twitch.destination() }
              : await vault.resolve(options),
          codec,
        )
      } catch {
        return { ok: false, note: 'Check the server address and stream key, then try again.' }
      }
      console.log('Streaming encoder', codec)
      launch(job, argv, options.encoded ? null : codec)
    } else {
      const extension = options.encoded ? '.mp4' : '.webm'
      const now = new Date()
      const local = new Date(now - now.getTimezoneOffset() * 60000)
      const stamp = local.toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '')
      const name = 'Vopicast-' + stamp + extension
      let filePath
      if (options.auto) {
        const folder = path.join(app.getPath('videos'), 'Vopicast')
        fs.mkdirSync(folder, { recursive: true })
        filePath = path.join(folder, name)
      } else {
        const choice = await dialog.showSaveDialog(win, {
          defaultPath: path.join(app.getPath('videos'), name),
          filters: [{ name: 'Video', extensions: [extension.slice(1)] }],
        })
        if (choice.canceled || closing) return { ok: false, note: 'Recording canceled.' }
        filePath = choice.filePath
      }
      // Automatic names must never replace an earlier recording.
      if (options.auto && fs.existsSync(filePath))
        filePath = filePath.replace(extension, '-' + Date.now() + extension)
      if (options.encoded) {
        job.file = filePath
        launch(job, recordArgs(filePath))
      } else {
        job.stream = fs.createWriteStream(filePath, { flags: options.auto ? 'wx' : 'w' })
        job.done = new Promise((resolve) => job.stream.once('close', resolve))
      }
    }
    job.wake = powerSaveBlocker.start('prevent-display-sleep')
    jobs[kind] = job
    job.stream.on('error', (error) => fail(job, job.reason || 'Output write failed ' + error.code))
    return { ok: true }
  }
  function launch(job, argv, codec) {
    const { kind } = job
    const child = spawn(ffmpeg, argv, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    child.stderr.on('data', (data) => {
      // Only classify known failure types. FFmpeg messages can contain the stream key.
      const message = data.toString()
      if (
        /broken pipe|reset by peer|network is unreachable|I\/O error|Error submitting a packet/i.test(
          message,
        )
      )
        job.reason ||= 'Stream receiver disconnected'
      else if (/invalid data|error parsing|corrupt|invalid packet/i.test(message))
        job.reason ||= 'Invalid input from recorder'
      else if (/encoder|encoding/i.test(message)) job.reason ||= 'Video encoder error'
    })
    job.child = child
    job.stream = child.stdin
    job.done = new Promise((resolve) => {
      child.once('error', () => fail(job))
      child.once('close', (code) => {
        if (code !== 0 || !job.ending) fail(job, job.reason || 'Encoder stopped with code ' + code)
        resolve()
      })
    })
    let progress = ''
    child.stdout.on('data', (data) => {
      progress = (progress + data.toString()).slice(-8192)
      if (progress.includes('progress=')) {
        const fps = progress.match(/^fps=([\d.]+)/m)
        const rate = progress.match(/^bitrate=\s*([\d.]+)kbits/m)
        if (codec && fps && rate)
          status({
            type: 'stats',
            kind,
            codec,
            fps: Math.round(+fps[1]),
            rate: (+rate[1] / 1000).toFixed(1) + ' Mbps',
          })
        progress = ''
      }
      // Packaging alone never reports frames, but every mode reports how much has gone out.
      const flowing = /^(frame=\s*|out_time_us=)[1-9]/m.test(data.toString())
      if (kind !== 'record' && jobs[kind] === job && !job.ready && flowing) {
        job.ready = true
        clearTimeout(job.timeout)
        status({ type: 'sending', kind })
      }
    })
    if (kind !== 'record') job.timeout = setTimeout(() => fail(job, 'Connection timed out'), 25000)
  }
  handle('write', ({ kind, chunk }) => {
    const job = jobs[kind]
    if (!job || job.failed || job.ending || !(chunk instanceof ArrayBuffer)) return false
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        fail(job, 'Encoder or disk stalled')
        resolve(false)
      }, 15000)
      job.stream.write(Buffer.from(chunk), (error) => {
        clearTimeout(timer)
        resolve(!error && !job.failed)
      })
    })
  })
  function finish(kind) {
    const job = jobs[kind]
    if (!job) return false
    // Closing the window and the page can both ask. Finish each output once.
    return (job.finished ??= complete(kind, job))
  }
  async function complete(kind, job) {
    job.ending = true
    clearTimeout(job.timeout)
    job.stream.end()
    const timer = setTimeout(() => fail(job), 8000)
    await job.done
    clearTimeout(timer)
    if (powerSaveBlocker.isStarted(job.wake)) powerSaveBlocker.stop(job.wake)
    if (job.file && !job.failed) await indexRecording(job.file)
    if (jobs[kind] === job) jobs[kind] = null
    if (closing === 'stopping' && !busy()) setImmediate(() => win.isDestroyed() || win.destroy())
    return !job.failed
  }
  handle('finish', finish)
  win.on('close', (event) => {
    if (!busy()) return
    event.preventDefault()
    if (!closing) confirmClose()
  })
  async function confirmClose() {
    closing = 'asking'
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      message: isLive() ? 'You are live. End the stream and close?' : 'Stop recording and close?',
      detail: jobs.record ? 'Your recording will be saved.' : undefined,
      buttons: [isLive() ? 'End stream and close' : 'Stop and close', 'Keep going'],
      defaultId: 1,
      cancelId: 1,
    })
    if (response !== 0) return (closing = '')
    closing = 'stopping'
    if (!busy()) return win.destroy()
    status({ type: 'stop' })
    // An unresponsive window must not keep the stream alive.
    setTimeout(async () => {
      await Promise.all(Object.keys(jobs).map(finish))
      if (!win.isDestroyed()) win.destroy()
    }, 12000)
  }
  return {
    active: () => ({ live: isLive(), record: !!jobs.record }),
    finishAll: () => Promise.all(Object.keys(jobs).map(finish)),
  }
}
