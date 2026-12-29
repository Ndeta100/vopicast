import { useEffect, useRef, useState } from 'react'
import { Check, CircleX, Gauge, LoaderCircle, TriangleAlert } from 'lucide-react'
import { cameraSettings, micFailure } from '../media/devices.mjs'
import { measure } from '../media/engine.mjs'
import { openMic } from '../media/microphone.mjs'
import { advise } from '../studio/advice.mjs'
import { pictureOf, profiles } from '../studio/options.mjs'

const icons = { good: Check, warn: TriangleAlert, bad: CircleX }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const db = (power) => 10 * Math.log10(Math.max(1e-12, power))

// Loudness over a while, in short pieces, so that pauses and clicks can be told from speech.
async function listen(meter, ms, gone) {
  const samples = new Float32Array(meter.fftSize)
  const levels = []
  for (let at = 0; at < ms && !gone(); at += 50) {
    await wait(50)
    meter.getFloatTimeDomainData(samples)
    levels.push(db(samples.reduce((sum, v) => sum + v * v, 0) / samples.length))
  }
  return levels.sort((a, b) => a - b)
}
const part = (levels, share) => levels[Math.floor((levels.length - 1) * share)] ?? -120

// One button that tests this PC for real and says what to change. Everything stays on the PC. The
// upload test has its own button, because it sends data over the internet.
export function Readiness({ dialog, desktop, options, update, media, phase, openGoLive }) {
  const [facts, setFacts] = useState(null)
  const [step, setStep] = useState('')
  const [applied, setApplied] = useState(false)
  const run = useRef(0)
  const stop = () => {
    run.current++
    setStep('')
  }
  useEffect(() => stop, [])

  async function checkMic(gone) {
    const open = media.current.mic?.srcObject
    const ctx = new AudioContext({ sampleRate: 48000 })
    let own
    try {
      // The way it comes in, before any cleanup, because cleanup is what this may recommend.
      if (!open)
        own = await openMic(ctx, { ...options, aiNoise: false, voice: false }, desktop).catch(
          (error) => ({ error: micFailure(error, options.micId, options.nativeMic) }),
        )
      if (own?.error) return own
      const meter = ctx.createAnalyser()
      meter.fftSize = 2048
      ctx.createMediaStreamSource(open || own.stream).connect(meter)
      await ctx.resume()
      await wait(400)
      setStep('Stay quiet for a moment…')
      const quiet = await listen(meter, 2000, gone)
      setStep('Now say something, as you would on stream…')
      const loud = await listen(meter, 3500, gone)
      return { noise: part(quiet, 0.5), speech: part(loud, 0.85) }
    } finally {
      own?.stop?.()
      ctx.close()
    }
  }
  async function checkCamera() {
    let video = media.current.camera,
      own
    try {
      if (!video) {
        const known = await navigator.mediaDevices.enumerateDevices()
        if (!known.some(({ kind }) => kind === 'videoinput')) return undefined
        own = await navigator.mediaDevices.getUserMedia({ video: cameraSettings(options) })
        video = document.createElement('video')
        Object.assign(video, { muted: true, playsInline: true, srcObject: own })
        await video.play()
        await wait(1200)
      }
      // Counts what the camera delivers, whether or not this window is in front.
      const track = video.srcObject.getVideoTracks()[0].clone()
      const reader = new MediaStreamTrackProcessor({ track }).readable.getReader()
      let frames = 0
      const count = async () => {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) return
          value.close()
          frames++
        }
      }
      const counting = count().catch(() => {})
      await wait(1500)
      track.stop()
      reader.cancel().catch(() => {})
      await counting
      const fps = (frames * 1000) / 1500
      return { width: video.videoWidth, height: video.videoHeight, fps }
    } catch {
      return {
        error: 'The camera did not open. Close other apps that use it, or choose another one.',
      }
    } finally {
      own?.getTracks().forEach((track) => track.stop())
    }
  }
  async function start() {
    const mine = ++run.current
    const gone = () => run.current !== mine
    const add = (more) => !gone() && setFacts((now) => ({ ...now, ...more }))
    setApplied(false)
    setFacts({ wanted: pictureOf(options).quality })
    setStep('Testing your graphics card…')
    const window = {}
    for (const [quality, [width, fps, rate]] of Object.entries(profiles)) {
      window[quality] = await measure(width, fps, rate * 1000, 90).catch(() => null)
      if (gone()) return
    }
    add({ window })
    setStep('Looking at this PC…')
    const system = await desktop?.readiness(pictureOf(options).quality).catch(() => null)
    if (gone()) return
    add({ system })
    const mic = await checkMic(gone)
    if (gone()) return
    add({ mic })
    setStep('Looking at your camera…')
    const camera = await checkCamera()
    add({ camera })
    if (!gone()) setStep('')
  }
  async function upload() {
    const mine = ++run.current
    setStep('Testing your upload…')
    const speed = await desktop.uploadSpeed().catch(() => null)
    if (run.current !== mine) return
    setFacts((now) => ({ ...now, upload: speed }))
    setStep('')
  }
  const advice = facts && advise(facts)
  const changes = advice ? Object.keys(advice.changes) : []
  const done = facts && !step
  return (
    <dialog className="readiness" ref={dialog} onClose={stop}>
      <h2>
        {done
          ? {
              good: 'You are ready',
              warn: 'Ready, with a few tips',
              bad: 'Something needs your attention',
            }[advice.state]
          : 'Check my setup'}
      </h2>
      <p>
        {facts
          ? step || `Best quality for this PC: ${advice.quality}`
          : 'Tests your graphics card, microphone and camera, and finds the best quality for this PC. It takes about half a minute. Nothing is recorded or sent.'}
      </p>
      {advice && (
        <ul>
          {advice.rows.map(({ id, state, title, text }) => {
            const Icon = icons[state]
            return (
              <li key={id} data-state={state}>
                <Icon />
                <div>
                  <b>{title}</b>
                  <span>{text}</span>
                </div>
              </li>
            )
          })}
          {step && (
            <li data-state="now" aria-live="polite">
              <LoaderCircle />
              <div>
                <b>{step}</b>
              </div>
            </li>
          )}
        </ul>
      )}
      {done && desktop?.uploadSpeed && facts.upload === undefined && (
        <button className="wide" onClick={upload}>
          <Gauge />
          Test my upload too · sends test data to Cloudflare
        </button>
      )}
      <div className="row">
        <button onClick={() => dialog.current.close()}>Close</button>
        {!facts || step ? (
          <button className="primary" disabled={!!step || !!phase} onClick={start}>
            {step ? 'Checking…' : 'Start check'}
          </button>
        ) : changes.length && !applied ? (
          <button
            className="primary"
            disabled={!!phase}
            onClick={() => {
              update(advice.changes)
              setApplied(true)
            }}
          >
            Use these settings
          </button>
        ) : (
          <button
            className="primary"
            onClick={() => {
              dialog.current.close()
              openGoLive()
            }}
          >
            Go live
          </button>
        )}
      </div>
    </dialog>
  )
}
