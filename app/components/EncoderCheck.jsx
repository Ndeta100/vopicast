import { useState } from 'react'
import { Gauge } from 'lucide-react'
import { measure } from '../media/engine.mjs'
import { pictureOf } from '../studio/options.mjs'
export function EncoderCheck({ options, disabled }) {
  const { width, fps, quality } = pictureOf(options)
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)
  async function check() {
    setBusy(true)
    setResult('')
    const speed = await measure(width, fps, 6000).catch(() => null)
    setBusy(false)
    if (!speed)
      setResult(
        'The WebCodecs audio and video test failed. Try 720p30 and check a short recording.',
      )
    else if (speed >= fps * 2)
      setResult(`Test frames encoded at ${speed} fps. Check your actual scene before going live.`)
    else setResult('This quality may stutter while gaming. Choose a lower one.')
  }
  return (
    <div className="check">
      <button onClick={check} disabled={disabled || busy}>
        <Gauge />
        {busy ? 'Testing…' : 'Can this PC handle ' + quality + '?'}
      </button>
      <p aria-live="polite">{result || 'Takes a few seconds. Nothing is recorded or sent.'}</p>
    </div>
  )
}
