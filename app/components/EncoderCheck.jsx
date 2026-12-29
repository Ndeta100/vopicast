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
    const speed = await measure(width, fps, 6000)
    setBusy(false)
    if (!speed)
      setResult('No graphics encoder found. Vopicast will use the processor. Try 720p30 first.')
    else if (speed >= fps * 2)
      setResult(`Ready. Your graphics card is ${Math.floor(speed / fps)}× faster than needed.`)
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
