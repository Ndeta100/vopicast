import { useEffect, useRef, useState } from 'react'
import { cameraSettings, micFailure, db } from '../media/devices.mjs'
import { openMic } from '../media/microphone.mjs'
import { Activity } from 'lucide-react'

export function DeviceCheck({ settings, options, disabled, desktop }) {
  const [result, setResult] = useState('')
  const [running, setRunning] = useState(false)
  const session = useRef(null)
  useEffect(() => {
    const dialog = settings.current
    function cancel() {
      session.current?.abort()
    }
    dialog.addEventListener('close', cancel)
    return () => {
      dialog.removeEventListener('close', cancel)
      cancel()
    }
  }, [settings])
  async function check(micOnly) {
    const controller = new AbortController()
    session.current = controller
    const { signal } = controller
    let input
    const sources = []
    const audio = new AudioContext({ sampleRate: 48000 })
    const video = document.createElement('video')
    video.muted = true
    const stop = () => {
      input?.stop()
      sources.forEach((stream) => stream.getTracks().forEach((track) => track.stop()))
      video.srcObject = null
      if (audio.state !== 'closed') audio.close()
    }
    signal.addEventListener('abort', stop)
    const canceled = new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(Error('Canceled')), { once: true })
    })
    const timeout = setTimeout(() => controller.abort(), 15000)
    setRunning(true)
    setResult('Checking permissions…')
    const messages = []
    try {
      const open = async () => {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: cameraSettings(options),
        })
        sources.push(stream)
        if (signal.aborted) {
          stop()
          throw Error('Canceled')
        }
        return stream
      }
      let analyser,
        peak = 0,
        power = 0,
        count = 0,
        frames = 0
      if (!micOnly)
        try {
          video.srcObject = await Promise.race([open(), canceled])
          await Promise.race([video.play(), canceled])
          function frame() {
            frames++
            if (!signal.aborted && video.srcObject) video.requestVideoFrameCallback(frame)
          }
          video.requestVideoFrameCallback(frame)
        } catch {
          messages.push('Camera unavailable')
        }
      if (signal.aborted) return
      try {
        input = await Promise.race([openMic(audio, options, desktop, signal), canceled])
        const mic = input.stream
        analyser = audio.createAnalyser()
        audio.createMediaStreamSource(mic).connect(analyser)
        await Promise.race([audio.resume(), canceled])
      } catch (error) {
        messages.push(micFailure(error, options.micId, options.nativeMic))
        if (micOnly) return setResult(messages.join(' · '))
      }
      setResult('Speak for three seconds…')
      frames = 0
      const start = performance.now()
      const samples = new Float32Array(2048)
      for (let i = 0; i < 60 && !signal.aborted; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        if (analyser) {
          analyser.getFloatTimeDomainData(samples)
          for (const value of samples) {
            peak = Math.max(peak, Math.abs(value))
            // Give automatic gain and neural suppression one second to settle.
            if (i >= 20) {
              power += value * value
              count++
            }
          }
        }
      }
      if (video.srcObject)
        messages.push(
          frames
            ? video.videoWidth +
                ' × ' +
                video.videoHeight +
                ' · ' +
                frames +
                ' frames · ' +
                Math.round((frames * 1000) / (performance.now() - start)) +
                ' fps'
            : 'No camera frames',
        )
      if (analyser)
        messages.push(
          peak > 0.0001
            ? 'Mic detected · ' +
                audio.sampleRate +
                ' Hz · Peak ' +
                db(peak) +
                ' dBFS · RMS ' +
                db(Math.sqrt(power / Math.max(1, count))) +
                ' dBFS' +
                (peak > 0.95 ? ' · Lower input gain' : peak < 0.01 ? ' · Quiet signal' : '')
            : 'No microphone signal',
        )
      setResult(messages.join(' · '))
    } finally {
      if (signal.aborted) setResult('Check canceled or timed out.')
      clearTimeout(timeout)
      session.current = null
      stop()
      setRunning(false)
    }
  }
  return (
    <div className="check">
      <button disabled={disabled || running} onClick={() => check(false)}>
        <Activity />
        Test camera and mic
      </button>
      <button disabled={disabled || running} onClick={() => check(true)}>
        Test mic only
      </button>
      <p aria-live="polite">
        {result ||
          (disabled
            ? 'Stop output and turn off camera and mic to test.'
            : 'Three-second local test. No media is saved or sent.')}
      </p>
    </div>
  )
}
