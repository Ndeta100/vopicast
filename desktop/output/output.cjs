const { app, dialog, powerSaveBlocker, safeStorage, shell } = require('electron')
const path = require('node:path')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const ffmpeg = require('ffmpeg-static')
const { args, recordArgs, indexRecording } = require('./encoder.cjs')
const hardware = require('./hardware.cjs')
const { Timeline, standby } = require('./continuity.cjs')
const { createBroadcaster } = require('./broadcaster.cjs')
const { describeFreeze, remember } = require('./freeze.cjs')
const bindClips = require('./clips.cjs')
const createVault = require('../accounts/destination.cjs')
const bindTwitch = require('../accounts/twitch-window.cjs')
const bindYoutube = require('../accounts/youtube-window.cjs')

// Where each platform shows the stream key and the incoming picture.
const PAGES = {
  twitch: 'https://dashboard.twitch.tv/settings/stream',
  youtube: 'https://www.youtube.com/live_dashboard',
  kick: 'https://dashboard.kick.com/stream',
  facebook: 'https://www.facebook.com/live/producer',
  tiktok: 'https://livecenter.tiktok.com/producer',
  'camera-privacy': 'ms-settings:privacy-webcam',
  'youtube-terms': 'https://www.youtube.com/t/terms',
  'google-privacy': 'https://policies.google.com/privacy',
  source: 'https://github.com/Ndeta100/vopicast',
  report: 'https://github.com/Ndeta100/vopicast/issues/new/choose',
  download: 'https://github.com/Ndeta100/vopicast/releases/latest',
  streambeats: 'https://www.streambeats.com/',
  'audio-library': 'https://www.youtube.com/audiolibrary',
  'google-access': 'https://myaccount.google.com/permissions',
}

const heights = { 720: 1280, 1080: 1920, 1280: 720, 1920: 1080 }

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
    if (job.slate || job.continued)
      setImmediate(() => {
        if (jobs[job.kind] === job) finish(job.kind)
      })
    job.child?.kill()
    job.stream.destroy()
    status({ type: 'failed', kind: job.kind, reason })
  }
  const youtube = bindYoutube(win, bridge)
  const twitch = bindTwitch(win, bridge)
  bindClips(win, bridge, log)
  const broadcaster = createBroadcaster(log)
  bridge.on('output:handover', broadcaster.describe)
  bridge.on('output:layers', broadcaster.layers)
  let doing = null
  bridge.on('output:doing', (said) => (doing = remember(doing, said, Date.now())))
  const vault = createVault(app.getPath('userData'), safeStorage)
  handle('page', (id) => Object.hasOwn(PAGES, id) && shell.openExternal(PAGES[id]))
  handle('servers', () => vault.servers())
  handle('save', (data) => vault.save(data))
  handle('forget', (server) => vault.clear(server))
  handle('start', async (options) => {
    const kind = options.live ? (options.second ? 'live2' : 'live') : 'record'
    if (options.resume) {
      const job = jobs[kind]
      if (
        !job?.slate ||
        job.ending ||
        job.failed ||
        closing ||
        !options.encoded ||
        job.width !== options.width ||
        job.fps !== options.fps
      )
        return {
          ok: false,
          note: 'Cannot resume this stream. Check the original quality and orientation.',
        }
      job.slate()
      job.slate = null
      clearTimeout(job.deadline)
      // The part recorded without the window is complete. A new recording starts from the studio.
      if (jobs.record?.continued) finish('record')
      protect(job)
      job.wrote = 0
      job.ready = false
      job.timeout = setTimeout(() => fail(job, 'Connection timed out'), 25000)
      return { ok: true }
    }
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
      job.encoder = options.encoded ? 'WebCodecs' : codec
      console.log('Streaming encoder', job.encoder)
      launch(job, argv, options.encoded ? null : codec)
      if (
        options.continuity &&
        options.encoded &&
        kind === 'live' &&
        [30, 60].includes(options.fps) &&
        [720, 1080, 1280, 1920].includes(options.width)
      ) {
        const timeline = new Timeline()
        job.stream.on('error', () => fail(job))
        timeline.pipe(job.stream)
        job.stream = timeline
        job.width = options.width
        job.fps = options.fps
        job.platform = options.platform
        job.kbps = options.kbps
        protect(job)
      }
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
        const stems = Array.isArray(options.stems) && options.stems.length < 8 && options.stems
        launch(job, recordArgs(filePath, stems && stems.map((name) => String(name).slice(0, 40))))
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
  // The program that can take over is ready a moment after the stream starts.
  function protect(job) {
    job.native = false
    broadcaster.start({ ...job, height: heights[job.width] }, () => {
      job.native = true
      if (job.ready && jobs[job.kind] === job) tellSending(job)
    })
  }
  const tellSending = (job) =>
    status({
      type: 'sending',
      kind: job.kind,
      encoder: job.encoder,
      protected: job.width && (job.native ? 'live' : 'standby'),
    })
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
        tellSending(job)
      }
    })
    if (kind !== 'record') job.timeout = setTimeout(() => fail(job, 'Connection timed out'), 25000)
  }
  handle('write', ({ kind, chunk }) => {
    const job = jobs[kind]
    if (!job || job.failed || job.ending || job.slate || !(chunk instanceof ArrayBuffer))
      return false
    return new Promise((resolve) => {
      job.writing = true
      const timer = setTimeout(() => {
        fail(job, 'Encoder or disk stalled')
        resolve(false)
      }, 15000)
      job.stream.write(Buffer.from(chunk), (error) => {
        clearTimeout(timer)
        job.writing = false
        job.wrote = Date.now()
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
    if (job.continued) {
      job.continued.unpipe(job.stream)
      job.continued.destroy()
    }
    clearTimeout(job.deadline)
    job.slate?.()
    job.slate = null
    if (kind === 'live') broadcaster.stop()
    clearTimeout(job.timeout)
    job.stream.end()
    const timer = setTimeout(() => fail(job), 8000)
    await job.done
    clearTimeout(timer)
    if (powerSaveBlocker.isStarted(job.wake)) powerSaveBlocker.stop(job.wake)
    if (job.file && !job.failed) await indexRecording(job.file)
    if (jobs[kind] === job) jobs[kind] = null
    status({ type: 'finished', kind })
    if (job.continued && jobs.live?.slate) status({ type: 'hold', hold: held(jobs.live) })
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
  // A window can also freeze without breaking. Viewers would see a still picture, so after five
  // seconds it counts as broken. A slow connection does not: then a write is still waiting.
  let checked = Date.now()
  const watch = setInterval(() => {
    const now = Date.now()
    const slept = now - checked > 4000
    checked = now
    const job = jobs.live
    if (!job?.wrote || job.slate || job.ending || job.failed || job.writing || closing) return
    if (slept) return (job.wrote = now)
    if (now - job.wrote < 5000 || !broadcaster.ready() || contents.isDestroyed()) return
    log.write(
      'The window froze during a stream',
      describeFreeze({ now, wrote: job.wrote, doing, metrics: app.getAppMetrics() }),
    )
    job.wrote = 0
    doing = null
    contents.forcefullyCrashRenderer()
  }, 1000)
  win.on('closed', () => {
    clearInterval(watch)
    broadcaster.stop()
  })

  const held = (job) => ({
    // Without an end when the real picture goes on.
    until: job.until,
    platform: job.platform,
    kbps: job.kbps,
    width: job.width,
    fps: job.fps,
    recording: !!jobs.record,
  })
  function stand(job) {
    const expire = () => {
      if (jobs.live === job && job.slate) finish('live')
    }
    job.slate = standby(job.stream, job.width, job.fps, expire)
    job.deadline = setTimeout(expire, 60000)
    job.until = Date.now() + 60000
  }
  // Keeps recording while the window restarts, as a second file. The first one is finished safely.
  async function goOnRecording(source) {
    if (source.destroyed || !broadcaster.onAir()) {
      log.write('Recording', 'Could not continue after takeover')
      return
    }
    const result = await open('record', { encoded: true, auto: true }).catch(() => null)
    const job = jobs.record
    if (!result?.ok || !job) return source.destroy()
    job.continued = source
    const stalled = () => {
      if (job.ending || jobs.record !== job) return
      log.write('Recording', 'Stopped the takeover recording because the disk fell behind')
      finish('record')
    }
    if (source.destroyed) return stalled()
    source.once('overflow', stalled)
    source.pipe(job.stream)
  }
  return {
    async recover() {
      const job = jobs.live
      const usable = !closing && job?.width && job.ready && !job.failed && !job.ending
      // The window broke again while the broadcaster is on air. Viewers notice nothing.
      if (usable && job.slate && broadcaster.onAir()) return held(job)
      if (usable && !job.slate) {
        const recording = !!jobs.record
        const taken = broadcaster.takeOver(job.stream, () => {
          // The broadcaster failed too, so viewers get the standby picture.
          if (jobs.live !== job || !job.slate) return
          log.write('Broadcaster', 'Switched to the standby picture')
          stand(job)
          if (jobs.record?.continued) finish('record')
          status({ type: 'hold', hold: held(job) })
        })
        if (taken) {
          job.slate = taken.stop
          job.until = null
          log.write('Broadcaster', 'Took over the stream')
        } else stand(job)
        await Promise.all(['record', 'live2'].map(finish))
        if (taken && recording && job.slate) await goOnRecording(taken.copy)
        else taken?.copy.destroy()
        if (job.slate) return held(job)
      }
      await Promise.all(Object.keys(jobs).map(finish))
      return null
    },
    active: () => ({ live: isLive(), record: !!jobs.record }),
    finishAll: () => Promise.all(Object.keys(jobs).map(finish)),
  }
}
