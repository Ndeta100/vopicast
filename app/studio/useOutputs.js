import { useEffect, useRef, useState } from 'react'
import { createClipBuffer } from '../media/clip.mjs'
import { createEngine, hardwareReady } from '../media/engine.mjs'
import { heightOf } from '../media/frame.mjs'
import { begin, recordingKbps } from '../media/output.mjs'
import { platformFor, platforms } from '../media/platforms.mjs'
import { pictureOf } from './options.mjs'

// Sending is not the same as being seen. Some platforms wait for a button on their own page.
const quiet = { phase: '', health: 'good', platform: '', seen: false }
const worst = ['good', 'eased', 'slow', 'bad']
const slots = ['live', 'live2']
// How a stream ends when the person asked for it.
const wanted = ['Stream ended.', 'Reconnect canceled.']

// The stream, a second platform if there is one, and the recording. They run separately. Everything
// with the same shape shares one encode.
export function useOutputs({ canvas, audio, desktop, options, picture, scene, say, report }) {
  const running = useRef({})
  const began = useRef({})
  const engine = useRef(null)
  const other = useRef(null)
  const copying = useRef(false)
  const failure = useRef('')
  const latest = useRef({})
  const [streams, setStreams] = useState({ live: quiet, live2: quiet })
  const [recording, setRecording] = useState('')
  const [stats, setStats] = useState(null)
  // When the stream or recording began. Only the clock in the header counts the seconds.
  const [since, setSince] = useState(0)
  const [download, setDownload] = useState('')
  // The second picture, when one platform is wide and the other is tall.
  const [second, setSecond] = useState(null)

  // The health is reported twice a second and rarely changes, so most reports cost nothing.
  const change = (slot, patch) =>
    setStreams((prev) =>
      Object.entries(patch).every(([name, value]) => prev[slot][name] === value)
        ? prev
        : { ...prev, [slot]: { ...prev[slot], ...patch } },
    )
  const list = slots
    .filter((slot) => streams[slot].phase)
    .map((slot) => ({ slot, ...streams[slot], name: platforms[streams[slot].platform]?.name }))
  latest.current = { list, stats, report, scene }
  const sending = list.filter(({ phase }) => phase === 'Sending')
  // Still live as long as one platform gets the picture. The status bar names the one that does not.
  const live = (sending[0] || list[0])?.phase || ''
  const health = sending.reduce(
    (now, item) => (worst.indexOf(item.health) > worst.indexOf(now) ? item.health : now),
    'good',
  )

  useEffect(
    () =>
      desktop?.subscribe((info) => {
        if (info?.type === 'sending' && slots.includes(info.kind))
          change(info.kind, { encoder: info.encoder, protected: info.protected })
        if (info?.type === 'stats') setStats({ fps: info.fps, rate: info.rate })
      }),
    [desktop],
  )
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => {
      const now = engine.current?.stats()
      const more = other.current?.engine.stats()
      if (now)
        setStats({ fps: now.fps, rate: (+now.mbps + +(more?.mbps || 0)).toFixed(1) + ' Mbps' })
      const { list, stats, report, scene } = latest.current
      desktop?.doing?.({ ...engine.current?.state(), scene, hidden: document.hidden })
      report.sample({
        streams: list.map((item) => ({
          ...item,
          name: item.platform === 'custom' ? 'your platform' : item.name,
        })),
        fps: now?.fps ?? stats?.fps,
        mbps: now ? +now.mbps + +(more?.mbps || 0) : parseFloat(stats?.rate),
        dropped: now?.dropped,
      })
    }, 1000)
    return () => {
      clearInterval(timer)
      latest.current.report.end(failure.current)
    }
  }, [!!live])
  useEffect(() => {
    if (!live && !recording) {
      began.current = {}
      return
    }
    const times = began.current
    times.live = live ? times.live || Date.now() : 0
    times.recording = recording ? times.recording || Date.now() : 0
    setSince(times.live || times.recording)
  }, [!!live, !!recording])
  useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download)
    },
    [download],
  )

  // One picture for each shape, with its own encode.
  function sourceFor({ second, tall }) {
    if (!second || tall === options.tall) {
      engine.current ??= createEngine()
      return { engine: engine.current, canvas: canvas.current, ...picture }
    }
    const shape = pictureOf({ ...options, tall })
    const drawn = document.createElement('canvas')
    Object.assign(drawn, { width: shape.width, height: heightOf(shape.width) })
    other.current = { engine: createEngine(), canvas: drawn, tall, ...shape }
    setSecond(other.current)
    return other.current
  }
  function start(destination = {}) {
    const kind = destination.live ? (destination.second ? 'live2' : 'live') : 'recording'
    const setPhase = destination.live ? (phase) => change(kind, { phase }) : setRecording
    if (running.current[kind]) return
    if (!destination.auto && !destination.second) say('')
    const id = destination.live && (destination.platform ?? platformFor(destination.server))
    if (destination.live) {
      failure.current = ''
      setStats(null)
      change(kind, { platform: id, health: 'good', seen: !platforms[id].confirm })
    }
    const copy = !!(
      destination.live &&
      !destination.second &&
      !destination.resume &&
      options.keepCopy &&
      !running.current.recording
    )
    if (copy) copying.current = true
    setPhase('Starting')
    try {
      const { engine, canvas, fps, rate, quality } = sourceFor(destination)
      running.current[kind] = begin({
        engine,
        canvas,
        track: audio().track,
        stems: audio().stems,
        fps,
        desktop,
        options: {
          live: false,
          encoder: options.encoder,
          reconnect: options.reconnect && !destination.resume,
          continuity: options.continuity,
          stems: options.stems,
          width: canvas.width,
          fps,
          platform: id,
          quality,
          kbps: Math.min(rate * 1000, destination.maxKbps || Infinity),
          ...destination,
        },
        status: (name) => {
          setPhase(name)
          if (destination.live && name !== 'Sending') change(kind, { health: 'good' })
        },
        health: (level) => change(kind, { health: level }),
        done: (note, url) => {
          running.current[kind] = null
          setPhase('')
          if (kind === 'live2') {
            other.current = null
            setSecond(null)
          }
          const left = slots.some((slot) => running.current[slot])
          if (destination.live && !left) failure.current = wanted.includes(note) ? '' : note
          // Say which one it was while the other carries on.
          const text = destination.live && left ? `${platforms[id].name}: ${note}` : note
          // Keep the reason a stream ended when its automatic recording finishes after it.
          say((prev) => (destination.auto && prev ? prev + ' ' + text : text))
          if (url) setDownload(url)
          if (destination.live && !left && copying.current) {
            copying.current = false
            stop('recording')
          }
        },
      })
      if (copy) start({ auto: true })
    } catch {
      running.current[kind] = null
      setPhase('')
      say('Unable to start capture.')
    }
  }
  const stop = (kind) =>
    (kind === 'live' ? slots : [kind]).forEach((name) => running.current[name]?.())

  // Keeps the last seconds ready for a clip. Returns null on a PC that cannot do it for free.
  async function remember(seconds, fail) {
    const { width, fps } = picture
    const kbps = recordingKbps(width, fps)
    if (options.encoder === 'cpu' || !(await hardwareReady(width, fps, kbps))) return null
    engine.current ??= createEngine()
    const buffer = createClipBuffer({ seconds, kbps, fail })
    const source = { canvas: canvas.current, track: audio().track, fps }
    const { detach } = engine.current.attach(source, buffer)
    return { buffer, detach }
  }

  return {
    live,
    streams: list,
    recording,
    phase: live || recording,
    health,
    // The one to name when something is wrong.
    troubled: list.length > 1 ? sending.find((item) => item.health === health)?.name : '',
    stats,
    since,
    download,
    second,
    seen: sending.some((item) => item.seen),
    confirmSeen: (slot = 'live') => change(slot, { seen: true }),
    start,
    stop,
    remember,
    stopAll: () => [...slots, 'recording'].forEach(stop),
    busy: () => Object.values(running.current).some(Boolean),
    frame: () => engine.current?.frame(),
    secondFrame: () => other.current?.engine.frame(),
  }
}
