import { useEffect, useRef, useState } from 'react'
import { cameraSettings, micSettings, db } from '../media/devices.mjs'
import { Activity } from 'lucide-react'

export function DeviceCheck({ settings, options, disabled }) {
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
  async function check() {
    const controller = new AbortController()
    session.current = controller
    const { signal } = controller
    const sources = []
    const audio = new AudioContext({ sampleRate: 48000 })
    const video = document.createElement('video')
    video.muted = true
    const stop = () => {
      sources.forEach((stream) => stream.getTracks().forEach((track) => track.stop()))
      video.srcObject = null
      if (audio.state !== 'closed') audio.close()
    }
    signal.addEventListener('abort', stop)
    const timeout = setTimeout(() => controller.abort(), 15000)
    setRunning(true)
    setResult('Checking permissions…')
    const messages = []
    try {
      const open = async (kind) => {
        const stream = await navigator.mediaDevices.getUserMedia({
          [kind]: kind === 'video' ? cameraSettings(options) : micSettings(options),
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
        frames = 0
      try {
        video.srcObject = await open('video')
        await video.play()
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
        const mic = await open('audio')
        analyser = audio.createAnalyser()
        audio.createMediaStreamSource(mic).connect(analyser)
        await audio.resume()
      } catch {
        messages.push('Microphone unavailable')
      }
      setResult('Speak for three seconds…')
      frames = 0
      const start = performance.now()
      const samples = new Float32Array(2048)
      for (let i = 0; i < 60 && !signal.aborted; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        if (analyser) {
          analyser.getFloatTimeDomainData(samples)
          for (const value of samples) peak = Math.max(peak, Math.abs(value))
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
      <button disabled={disabled || running} onClick={check}>
        <Activity />
        Test camera and mic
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
