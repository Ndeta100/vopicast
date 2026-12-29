import { Activity, ChartNoAxesColumn } from 'lucide-react'
import { heightOf } from '../media/frame.mjs'

const trouble = {
  slow: 'Your stream is falling a little behind. Viewers may see a delay.',
  eased: 'Quality lowered a little to keep your stream smooth. It will recover by itself.',
  bad: 'Your internet or PC cannot keep up. Pause downloads, or stop and restart at 720p.',
}

// One sentence about what is happening now, with problems first.
function describe({ live, phase, health, streams, troubled }, scene, sound, music) {
  if (streams.some((item) => item.phase === 'Sending') && trouble[health])
    return (troubled ? troubled + ': ' : '') + trouble[health]
  const lost = streams.find((item) => item.phase.startsWith('Reconnect'))
  if (lost && streams.length > 1) return `Lost ${lost.name} · Retrying automatically`
  if (scene === 'break')
    return 'Break active · Microphone and PC sound off' + (music ? ' · Music playing' : '')
  if (live === 'Connecting') return 'Connecting to your platform…'
  if (phase.startsWith('Reconnect')) return 'Connection lost · Retrying automatically'
  if (live === 'Sending')
    return streams.every((item) => item.seen)
      ? (streams.length > 1
          ? `Live on ${streams.map((item) => item.name).join(' and ')}`
          : 'Live') + ' · Connection healthy'
      : `Sending to ${streams.map((item) => item.name).join(' and ')} · Not confirmed live yet`
  if (phase === 'Recording') return 'Saving to disk'
  if (sound === 'all') return 'Viewers also hear other apps and notifications.'
  return 'Preview only · No broadcast'
}

export function StatusBar({ outputs, scene, width, fps, sound, music, openReport }) {
  const { live, phase, health, stats } = outputs
  const senders = outputs.streams.filter((item) => item.phase === 'Sending')
  const encoders = {
    h264_qsv: 'Intel Quick Sync',
    h264_nvenc: 'NVIDIA NVENC',
    h264_amf: 'AMD AMF',
    libx264: 'CPU x264',
    WebCodecs: 'WebCodecs H.264',
  }
  const detail = senders
    .map((item) =>
      [
        item.name,
        encoders[item.encoder],
        item.protected && (item.protected === 'live' ? 'Protected' : 'Standby enabled'),
      ]
        .filter(Boolean)
        .join(' · '),
    )
    .join(' / ')
  return (
    <footer className={live === 'Sending' ? health : ''}>
      <Activity />
      <div role="status">{describe(outputs, scene, sound, music)}</div>
      {openReport && !phase && (
        <button className="link" onClick={openReport}>
          <ChartNoAxesColumn />
          Last stream
        </button>
      )}
      <small title={detail}>
        {senders[0]?.encoder && (encoders[senders[0].encoder] || '') + ' · '}
        {phase === 'Sending' && stats ? stats.fps + ' fps · ' + stats.rate + ' · ' : ''}
        {width} × {heightOf(width)} · {fps} fps target
      </small>
    </footer>
  )
}
