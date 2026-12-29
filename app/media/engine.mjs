import { heightOf } from './frame.mjs'
import { audioConfig, audioTag, flvHeader, videoConfig, videoTag } from './flv.mjs'

const RATE = 48000
const settings = (width, fps, kbps) => ({
  codec: 'avc1.64002a',
  width,
  height: heightOf(width),
  framerate: fps,
  bitrate: kbps * 1000,
  bitrateMode: 'constant',
  latencyMode: 'realtime',
  hardwareAcceleration: 'prefer-hardware',
  avc: { format: 'avc' },
})
const sound = {
  codec: 'mp4a.40.2',
  sampleRate: RATE,
  numberOfChannels: 2,
  bitrate: 192000,
}
export async function hardwareReady(width, fps, kbps) {
  if (typeof VideoEncoder === 'undefined' || typeof MediaStreamTrackProcessor === 'undefined')
    return false
  try {
    const [video, audio] = await Promise.all([
      VideoEncoder.isConfigSupported(settings(width, fps, kbps)),
      AudioEncoder.isConfigSupported(sound),
    ])
    return video.supported && audio.supported
  } catch {
    return false
  }
}

const same = (a, b) => a?.length === b.length && b.every((value, i) => value === a[i])

// Place frames on an even grid. Returns -1 when the slot is already taken.
export function slot(elapsed, fps, last) {
  const ideal = Math.round((elapsed * fps) / 1000)
  const next = Math.max(ideal, last + 1)
  return next - ideal > 1 ? -1 : next
}

// The slowest stream decides the bitrate for everyone who shares the encode, because a recording can
// always keep up. A clip takes whatever there is.
export function shared(sinks) {
  const live = sinks.filter((sink) => sink.live)
  if (live.length) return Math.min(...live.map((sink) => sink.kbps))
  return (sinks.find((sink) => !sink.clip) || sinks[0])?.kbps
}

// One encode on the graphics card feeds every output. An output joins at the next key frame.
export function createEngine() {
  const sinks = new Set()
  let run = null

  function fail(session) {
    if (run !== session) return
    const lost = [...sinks]
    close()
    lost.forEach((sink) => sink.fail('Video encoder error'))
  }
  function close() {
    const session = run
    run = null
    sinks.clear()
    if (!session) return
    session.reader?.cancel().catch(() => {})
    session.copy?.stop()
    for (const encoder of [session.video, session.audio])
      if (encoder.state !== 'closed') encoder.close()
  }
  const wanted = () => shared([...sinks])
  function retune() {
    const kbps = wanted()
    if (!run || !kbps || kbps === run.kbps) return
    run.kbps = kbps
    run.video.configure(settings(run.canvas.width, run.fps, kbps))
  }
  function open({ canvas, track, fps }, kbps) {
    const session = {
      canvas,
      fps,
      kbps,
      start: performance.now(),
      last: -1,
      lastKey: -Infinity,
      wantKey: true,
      frames: 0,
      bytes: 0,
      dropped: 0,
    }
    run = session
    session.video = new VideoEncoder({
      output(chunk, meta) {
        if (run !== session) return
        const description = meta?.decoderConfig?.description
        if (description && !same(session.avcC, new Uint8Array(description)))
          session.avcC = new Uint8Array(description)
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        session.frames++
        session.bytes += data.length
        const packet = { ms: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key', data }
        for (const sink of [...sinks]) sink.video(packet, session)
      },
      error: () => fail(session),
    })
    session.video.configure(settings(canvas.width, fps, kbps))
    session.audio = new AudioEncoder({
      output(chunk, meta) {
        if (run !== session) return
        const description = meta?.decoderConfig?.description
        if (description) session.aac = new Uint8Array(description)
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        const packet = { ms: Math.max(0, Math.round(session.clock.next())), data }
        for (const sink of [...sinks]) sink.audio(packet, session)
      },
      error: () => fail(session),
    })
    session.audio.configure(sound)
    session.clock = audioClock()
    session.copy = track.clone()
    session.reader = new MediaStreamTrackProcessor({ track: session.copy }).readable.getReader()
    listen(session).catch(() => fail(session))
  }
  async function listen(session) {
    while (run === session) {
      const { value, done } = await session.reader.read()
      if (done) return
      if (run === session) {
        // Chromium stamps sound on the same clock as performance.now(). Arrival is the fallback.
        const arrived = performance.now() - (value.numberOfFrames * 1000) / RATE
        const stamped = value.timestamp / 1000
        const began = Math.abs(stamped - arrived) < 1000 ? stamped : arrived
        session.clock.heard(began - session.start, value.numberOfFrames)
        session.audio.encode(value)
      }
      value.close()
    }
  }
  return {
    // Called by the compositor straight after it draws.
    frame() {
      const session = run
      if (!session) return
      const n = slot(performance.now() - session.start, session.fps, session.last)
      if (n < 0) return
      // A busy card skips a frame instead of building up delay.
      if (session.video.encodeQueueSize > session.fps / 4) {
        session.dropped++
        return
      }
      session.last = n
      const keyFrame = session.wantKey || n - session.lastKey >= session.fps * 2
      if (keyFrame) {
        session.lastKey = n
        session.wantKey = false
      }
      const image = new VideoFrame(session.canvas, {
        timestamp: Math.round((n * 1e6) / session.fps),
      })
      try {
        session.video.encode(image, { keyFrame })
      } catch {
        fail(session)
      } finally {
        image.close()
      }
    },
    attach(source, sink) {
      sinks.add(sink)
      try {
        if (run) retune()
        else open(source, wanted())
      } catch (error) {
        close()
        throw error
      }
      run.wantKey = true
      return {
        retune,
        needKey: () => run && (run.wantKey = true),
        detach() {
          if (!sinks.delete(sink)) return
          if (sinks.size) retune()
          else close()
        },
      }
    },
    stats() {
      if (!run) return null
      const now = performance.now()
      const { frames, bytes, dropped, mark } = run
      run.mark = { now, frames, bytes }
      if (!mark || now === mark.now) return null
      const seconds = (now - mark.now) / 1000
      return {
        fps: Math.round((frames - mark.frames) / seconds),
        mbps: (((bytes - mark.bytes) * 8) / seconds / 1e6).toFixed(1),
        dropped,
      }
    },
  }
}

// Sound cards and the system clock drift apart over hours. Steer gently towards real time.
export function audioClock(packet = 1024) {
  const step = (packet * 1000) / RATE
  let origin = null,
    samples = 0,
    drift = 0,
    time = null
  return {
    heard(began, frames) {
      const start = began - (samples * 1000) / RATE
      samples += frames
      if (origin === null) origin = start
      // Late delivery is normal. A slow average ignores it and keeps the real drift.
      else drift += (start - origin - drift) * 0.002
    },
    next() {
      if (time === null) time = origin ?? 0
      const value = time
      const error = drift - (time - origin - (this.count ?? 0) * step)
      this.count = (this.count ?? 0) + 1
      time += step + Math.max(-0.5, Math.min(0.5, error))
      return value
    },
  }
}

// Turns encoder packets into a byte queue for one output, starting on a key frame.
export function createSink({ live, kbps, send, fail, onLag, overflow = 5000 }) {
  let base = null,
    avcC = null,
    heardConfig = false,
    waiting = true,
    ended = false,
    sending = false,
    newest = 0,
    idle = []
  const queue = []
  const lag = () => (queue.length ? newest - queue[0].ms : 0)
  async function pump() {
    if (sending) return
    sending = true
    while (queue.length && !ended) {
      // Everything ready goes in one message, up to a quarter second at a time.
      const parts = []
      const from = queue[0].ms
      while (queue.length && queue[0].ms - from <= 250) parts.push(queue.shift().bytes)
      const ok = await send(parts).catch(() => false)
      if (!ok) {
        if (!ended) fail('Output write failed')
        ended = true
      }
      onLag?.(lag())
    }
    sending = false
    idle.splice(0).forEach((done) => done())
  }
  function push(ms, bytes) {
    queue.push({ ms, bytes })
    newest = Math.max(newest, ms)
    if (live && lag() > overflow) {
      // Jump back to the present. A short skip is better than losing the stream.
      queue.length = 0
      waiting = true
      sink.needKey?.()
    }
    pump()
  }
  const sink = {
    live,
    kbps,
    fail(reason) {
      if (ended) return
      ended = true
      fail(reason)
    },
    video({ ms, key, data }, session) {
      if (ended || (waiting && !key)) return
      if (base === null) {
        base = ms
        push(0, flvHeader())
      }
      const at = ms - base
      if (session.avcC && session.avcC !== avcC) {
        avcC = session.avcC
        push(at, videoConfig(at, avcC))
      }
      if (session.aac && !heardConfig) {
        heardConfig = true
        push(at, audioConfig(at, session.aac))
      }
      waiting = false
      push(at, videoTag(at, key, data))
    },
    audio({ ms, data }, session) {
      if (ended || waiting || ms < base) return
      const at = ms - base
      if (!heardConfig) {
        heardConfig = true
        push(at, audioConfig(at, session.aac))
      }
      push(at, audioTag(at, data))
    },
    drain: () => (queue.length || sending ? new Promise((done) => idle.push(done)) : null),
    end: () => (ended = true),
    lag,
  }
  return sink
}

// Lower the bitrate while packets pile up, then recover slowly once the line is clear.
export function createPacer(target) {
  let kbps = target,
    changed = -Infinity,
    clearSince = null
  const floor = Math.min(target, 1000)
  return {
    get kbps() {
      return kbps
    },
    get reduced() {
      return kbps < target
    },
    update(lag, now) {
      if (lag > 800) {
        clearSince = null
        if (now - changed >= 3000 && kbps > floor) {
          kbps = Math.max(floor, Math.round(kbps * 0.7))
          changed = now
          return true
        }
      } else if (lag < 300) {
        clearSince ??= now
        if (kbps < target && now - clearSince >= 20000 && now - changed >= 20000) {
          kbps = Math.min(target, Math.round(kbps * 1.2))
          changed = now
          return true
        }
      } else clearSince = null
      return false
    },
  }
}

// A quick local speed check on generated pictures. Nothing is recorded or sent.
export async function measure(width, fps, kbps, frames = 180) {
  if (!(await hardwareReady(width, fps, kbps))) return null
  const canvas = new OffscreenCanvas(width, heightOf(width))
  const ctx = canvas.getContext('2d', { alpha: false })
  let done = 0,
    failed = false
  const encoder = new VideoEncoder({ output: () => done++, error: () => (failed = true) })
  try {
    encoder.configure(settings(width, fps, kbps))
    const start = performance.now()
    for (let i = 0; i < frames && !failed; i++) {
      ctx.fillStyle = 'hsl(' + i * 2 + ' 60% 40%)'
      ctx.fillRect(0, 0, width, canvas.height)
      ctx.fillStyle = 'white'
      ctx.fillRect((i * 17) % width, 0, 80, canvas.height)
      const image = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps) })
      encoder.encode(image, { keyFrame: i === 0 })
      image.close()
      while (encoder.encodeQueueSize > 4 && !failed)
        await new Promise((resolve) => setTimeout(resolve, 1))
    }
    await encoder.flush()
    return failed || !done ? null : Math.round((done * 1000) / (performance.now() - start))
  } catch {
    return null
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
