import { useEffect, useRef } from 'react'
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react'
import { useVisible } from '../studio/useVisible'

export function Channel({ id, enabled, muted, locked, level, onMute, onLevel, mixer, children }) {
  const ref = useRef(null)
  const peakLabel = useRef(null)
  const visible = useVisible()
  const mic = id === 'mic'
  const Icon = mic ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2
  const label = mic ? 'Microphone' : 'Game and PC sound'
  useEffect(() => {
    const meter = ref.current
    if (!enabled || locked || muted || !visible) {
      peakLabel.current.textContent = ''
      meter.style.transform = 'scaleX(0)'
      return
    }
    let hold = 0,
      held = 0
    const timer = setInterval(() => {
      const current = mixer.current?.peak(id) || 0
      meter.style.transform = 'scaleX(' + Math.min(1, current) + ')'
      meter.className = current > 0.97 ? 'hot' : current > 0.8 ? 'warm' : ''
      const now = performance.now()
      if (current > held || now > hold) {
        held = current
        hold = now + 500
        const db = Math.round((held - 1) * 60)
        peakLabel.current.textContent = held > 0 ? db + ' dB' : '−∞ dB'
        peakLabel.current.classList.toggle('hot', db >= -1)
      }
    }, 75)
    return () => clearInterval(timer)
  }, [enabled, id, mixer, locked, muted, visible])
  return (
    <div className="channel">
      <div className="line">
        <button
          className="icon"
          aria-label={(muted ? 'Unmute ' : 'Mute ') + label}
          disabled={!enabled || locked}
          onClick={onMute}
        >
          <Icon />
        </button>
        {label}
        <output
          ref={peakLabel}
          aria-live="off"
          title="Channel peak before master compression (dBFS)"
        />
        <small>{!enabled ? 'Off' : locked || muted ? 'Muted' : level + '%'}</small>
      </div>
      <div className="meter">
        <div ref={ref} />
      </div>
      <input
        aria-label={label + ' volume'}
        type="range"
        min="0"
        max="150"
        value={level}
        style={{ '--level': level / 1.5 + '%' }}
        onChange={(e) => onLevel(+e.target.value)}
      />
      {children}
    </div>
  )
}
