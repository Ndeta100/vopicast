import { Activity } from 'lucide-react'
import { heightOf } from '../media/frame.mjs'
import { platforms } from '../media/platforms.mjs'

const trouble = {
  slow: 'Your stream is falling a little behind. Viewers may see a delay.',
  eased: 'Quality lowered a little to keep your stream smooth. It will recover by itself.',
  bad: 'Your internet or PC cannot keep up. Pause downloads, or stop and restart at 720p.',
}

// One sentence about what is happening now, with problems first.
function describe({ live, phase, health, platform, seen }, scene, sound, music) {
  if (live === 'Sending' && trouble[health]) return trouble[health]
  if (scene === 'break')
    return 'Break active · Microphone and PC sound off' + (music ? ' · Music playing' : '')
  if (live === 'Connecting') return 'Connecting to your platform…'
  if (phase.startsWith('Reconnect')) return 'Connection lost · Retrying automatically'
  if (live === 'Sending')
    return seen
      ? 'Live · Connection healthy'
      : `Sending to ${platforms[platform].name} · Not confirmed live yet`
  if (phase === 'Recording') return 'Saving to disk'
  if (sound) return 'Viewers also hear other apps and notifications.'
  return 'Preview only · No broadcast'
}

export function StatusBar({ outputs, scene, width, fps, sound, music }) {
  const { live, phase, health, stats } = outputs
  return (
    <footer className={live === 'Sending' ? health : ''}>
      <Activity />
      <div role="status">{describe(outputs, scene, sound, music)}</div>
      <small>
        {phase === 'Sending' && stats ? stats.fps + ' fps · ' + stats.rate + ' · ' : ''}
        {width} × {heightOf(width)} · {fps} fps target
      </small>
    </footer>
  )
}
