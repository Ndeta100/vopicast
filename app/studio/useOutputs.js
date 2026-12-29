import { useEffect, useRef, useState } from 'react'
import { createEngine } from '../media/engine.mjs'
import { begin } from '../media/output.mjs'
import { platformFor, platforms } from '../media/platforms.mjs'

const clockText = (seconds) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .slice(seconds < 3600 ? 1 : 0)
    .map((n) => String(n).padStart(2, '0'))
    .join(':')

// The stream and the recording. They run separately and share one encode.
export function useOutputs({ canvas, audio, desktop, options, fps, rate, say }) {
  const running = useRef({})
  const began = useRef({})
  const engine = useRef(null)
  const [live, setLive] = useState('')
  const [recording, setRecording] = useState('')
  const [health, setHealth] = useState('good')
  const [stats, setStats] = useState(null)
  const [elapsed, setElapsed] = useState(0)
  const [download, setDownload] = useState('')
  // Sending is not the same as being seen. Some platforms wait for a button on their own page.
  const [platform, setPlatform] = useState('')
  const [seen, setSeen] = useState(false)

  useEffect(
    () =>
      desktop?.subscribe((info) => {
        if (info?.type === 'stats') setStats({ fps: info.fps, rate: info.rate })
      }),
    [desktop],
  )
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => {
      const now = engine.current?.stats()
      if (now) setStats({ fps: now.fps, rate: now.mbps + ' Mbps' })
    }, 1000)
    return () => clearInterval(timer)
  }, [!!live])
  useEffect(() => {
    if (!live && !recording) {
      began.current = {}
      return
    }
    const times = began.current
    times.live = live ? times.live || Date.now() : 0
    times.recording = recording ? times.recording || Date.now() : 0
    const tick = () => setElapsed(Math.floor((Date.now() - (times.live || times.recording)) / 1000))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [!!live, !!recording])
  useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download)
    },
    [download],
  )

  async function start(destination = {}) {
    const kind = destination.live ? 'live' : 'recording'
    const setPhase = destination.live ? setLive : setRecording
    if (running.current[kind]) return
    if (!destination.auto) say('')
    if (destination.live) {
      setStats(null)
      setHealth('good')
      const id = destination.twitch
        ? 'twitch'
        : destination.youtube
          ? 'youtube'
          : platformFor(destination.server)
      setPlatform(id)
      setSeen(!platforms[id].confirm)
    }
    const copy = !!(destination.live && options.keepCopy && !running.current.recording)
    setPhase('Starting')
    try {
      engine.current ??= createEngine()
      running.current[kind] = begin({
        engine: engine.current,
        canvas: canvas.current,
        track: audio().track,
        fps,
        desktop,
        options: {
          live: false,
          encoder: options.encoder,
          reconnect: options.reconnect,
          quality: options.quality,
          kbps: Math.min(rate * 1000, destination.maxKbps || Infinity),
          ...destination,
        },
        status: (name) => {
          setPhase(name)
          if (destination.live && name !== 'Sending') setHealth('good')
        },
        health: setHealth,
        done: (note, url) => {
          running.current[kind] = null
          setPhase('')
          // Keep the reason a stream ended when its automatic recording finishes after it.
          say((prev) => (destination.auto && prev ? prev + ' ' + note : note))
          if (url) setDownload(url)
          if (destination.live && copy) stop('recording')
        },
      })
      if (copy) start({ auto: true })
    } catch {
      setPhase('')
      say('Unable to start capture.')
    }
  }
  const stop = (kind) => running.current[kind]?.()

  return {
    live,
    recording,
    phase: live || recording,
    health,
    stats,
    clock: clockText(elapsed),
    download,
    platform,
    seen,
    confirmSeen: () => setSeen(true),
    start,
    stop,
    stopAll: () => ['live', 'recording'].forEach(stop),
    busy: () => Object.values(running.current).some(Boolean),
    frame: () => engine.current?.frame(),
  }
}
