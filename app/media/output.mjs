import { createPacer, createSink, hardwareReady } from './engine.mjs'
import { join } from './flv.mjs'

// Each queued chunk holds 300 ms of video that has not left the app yet.
export function healthOf(waiting, previous = 'good') {
  if (waiting >= 10) return 'bad'
  if (waiting >= 4) return previous === 'bad' ? 'bad' : 'slow'
  return waiting > 1 ? previous : 'good'
}

function ending({ live, auto }, failed) {
  if (live)
    return failed ? 'Stream interrupted. Check your server, key and connection.' : 'Stream ended.'
  if (failed) return 'Recording interrupted. Check disk space.'
  return auto ? 'Recording saved in Videos › Vopicast.' : 'Recording saved.'
}

// Two platforms at once are two separate outputs, so trouble with one never touches the other.
const kindOf = ({ live, second }) => (live ? (second ? 'live2' : 'live') : 'record')
const small = (width) => width === 1280 || width === 720
export const recordingKbps = (width, fps) => (small(width) ? 6000 : fps === 60 ? 16000 : 10000)

// Prefer one encode on the graphics card. Fall back to the browser recorder and FFmpeg.
async function attempt(session) {
  const { canvas, fps, options, desktop, engine } = session
  const kbps = options.live ? options.kbps : recordingKbps(canvas.width, fps)
  if (desktop && engine && options.encoder !== 'cpu')
    if (await hardwareReady(canvas.width, fps, kbps)) return encoded(session, kbps)
  if (options.resume) return session.done('Could not resume the hardware encoder.')
  return recorded(session)
}

async function encoded(session, kbps) {
  const { canvas, track, fps, options, desktop, engine, status, health, done } = session
  const stems = !options.live && options.stems ? session.stems : null
  const kind = kindOf(options)
  const pacer = createPacer(kbps)
  let opened = false,
    failed = false,
    stopping = false,
    level = 'good',
    handle,
    timer
  const sink = createSink({
    live: options.live,
    kbps,
    stems,
    size: { width: canvas.width, height: canvas.height },
    send: (parts) => desktop.write(kind, join(parts).buffer),
    fail: (reason) => stop(reason),
  })
  const unsubscribe = desktop.subscribe((event) => {
    if (event.kind !== kind) return
    if (event.type === 'failed') stop(event.reason)
    if (event.type === 'sending' && options.live && !stopping) status('Sending')
  })
  async function stop(reason) {
    if (stopping) return
    stopping = true
    failed = !!reason
    clearInterval(timer)
    handle?.detach()
    if (!opened) return
    status('Finishing')
    if (!failed)
      await Promise.race([sink.drain(), new Promise((resolve) => setTimeout(resolve, 3000))])
    sink.end()
    unsubscribe()
    const ok = await desktop.finish(kind).catch(() => false)
    done(reason || ending(options, !ok), undefined, failed || !ok)
  }
  function watch() {
    const lag = sink.lag()
    if (pacer.update(lag, performance.now())) {
      sink.kbps = pacer.kbps
      handle.retune()
    }
    level = healthOf(lag / 300, level === 'eased' ? 'good' : level)
    if (level === 'good' && pacer.reduced) level = 'eased'
    health?.(level)
  }
  try {
    const result = await desktop.start({
      ...options,
      encoded: true,
      stems: stems?.map(({ name }) => name),
    })
    if (!result.ok) {
      unsubscribe()
      done(result.note)
      return
    }
    opened = true
    if (stopping) throw Error()
    handle = engine.attach({ canvas, track, fps }, sink)
    sink.needKey = handle.needKey
    if (options.live) timer = setInterval(watch, 500)
    status(options.live ? 'Connecting' : 'Recording')
    return () => stop()
  } catch {
    unsubscribe()
    sink.end()
    if (opened) await desktop.finish(kind).catch(() => {})
    done('Video encoder could not start.', undefined, true)
  }
}

async function recorded({ canvas, track, fps, options, desktop, status, health, done }) {
  const kind = kindOf(options)
  const stream = canvas.captureStream()
  stream.addTrack(track)
  const chunks = []
  let reason = '',
    queue = Promise.resolve(),
    pending = 0,
    failed = false,
    unsubscribe,
    opened = false,
    level = 'good'
  const measure = () => {
    const now = healthOf(pending, level)
    if (options.live && now !== level) health?.(now)
    level = now
  }
  const release = () => {
    unsubscribe?.()
    stream.getVideoTracks()[0].stop()
  }
  try {
    const writer = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp8,opus',
      videoBitsPerSecond: recordingKbps(canvas.width, fps) * 1000,
      audioBitsPerSecond: 192000,
    })
    function stop() {
      if (writer.state !== 'inactive') writer.stop()
    }
    function fail(note) {
      reason ||= note
      failed = true
      stop()
    }
    if (desktop) {
      unsubscribe = desktop.subscribe((event) => {
        if (event.kind !== kind) return
        if (event.type === 'failed') fail(event.reason)
        if (event.type === 'sending' && writer.state === 'recording') status('Sending')
      })
      const result = await desktop.start(options)
      opened = result.ok
      if (!opened) {
        release()
        done(result.note)
        return
      }
      if (failed) throw Error()
    }
    writer.ondataavailable = ({ data }) => {
      if (!data.size || failed) return
      if (!desktop) {
        chunks.push(data)
        return
      }
      if (++pending > 50) return fail('Output queue full')
      measure()
      queue = queue
        .then(async () => {
          if (!failed && !(await desktop.write(kind, await data.arrayBuffer())))
            fail('Output write failed')
          pending--
          measure()
        })
        .catch(() => fail('Output channel closed'))
    }
    writer.onerror = (e) => fail('Media recorder error ' + e.error.name)
    writer.onstop = async () => {
      status('Finishing')
      release()
      await queue
      if (desktop) {
        const ok = await desktop.finish(kind).catch(() => false)
        done(reason || ending(options, failed || !ok), undefined, failed || !ok)
      } else if (chunks.length) {
        done(
          'Save your clip before starting another recording.',
          URL.createObjectURL(new Blob(chunks, { type: 'video/webm' })),
        )
      } else done('No video captured.')
    }
    writer.start(300)
    status(options.live ? 'Connecting' : 'Recording')
    return stop
  } catch {
    release()
    if (opened) await desktop.finish(kind)
    done('Could not start output. Check your devices and encoder.')
  }
}

// A new receiver needs a fresh WebM header and video keyframe on each attempt.
export function begin(session) {
  return supervise(session, attempt)
}

// Only a fault in the encoder is a reason to give up the graphics card.
const encoderFault = /^(Video encoder|Encoder stopped|Invalid input)/

export function supervise(session, open, delays = [2000, 4000, 8000], stable = 30000) {
  let stopped = false,
    finished = false,
    index = 0,
    timer,
    stopWriter,
    software = false
  function finish(note, url) {
    if (finished) return
    finished = true
    unsubscribe?.()
    clearTimeout(timer)
    session.done(note, url)
  }
  async function connect() {
    stopWriter = null
    if (stopped) return finish('Stream ended.')
    const options = { ...session.options }
    if (software) options.encoder = 'cpu'
    let sending = 0
    const stop = await open({
      ...session,
      options,
      status: (phase) => {
        if (phase === 'Sending') sending ||= performance.now()
        if (!finished) session.status(phase)
      },
      done: (note, url, retry) => {
        // A stream that recovered earns a full set of retries for the next outage.
        if (sending && performance.now() - sending >= stable) index = 0
        if (retry && options.live && options.reconnect && !stopped && index < delays.length) {
          stopWriter = null
          const delay = delays[index++]
          software ||= encoderFault.test(note) || index === delays.length
          session.status('Reconnecting ' + index + '/' + delays.length)
          timer = setTimeout(() => {
            timer = null
            connect().catch(() => finish('Reconnect failed.'))
          }, delay)
        } else finish(note, url)
      },
    })
    if (stopped) stop?.()
    else if (!timer && !finished) stopWriter = stop
  }
  let unsubscribe
  connect().catch(() => finish('Unable to start output.'))
  function end() {
    stopped = true
    if (timer) finish('Reconnect canceled.')
    else stopWriter?.()
  }
  // Closing the window ends the whole session, including any retry.
  unsubscribe = session.desktop?.subscribe((event) => {
    if (event.type === 'stop') end()
  })
  return end
}
