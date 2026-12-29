import { Mic, MicOff, Monitor, MonitorOff, Video, VideoOff } from 'lucide-react'

const words = { Connecting: 'Connecting', Sending: 'Live', Reconnecting: 'Reconnecting' }

// What the assistant is working with right now, so nobody has to ask or change tab.
export function StudioNow({ live, recording, sceneName, camera, screen, mic }) {
  const parts = [
    ['Screen', screen ? 'on' : 'off', screen ? Monitor : MonitorOff],
    ['Camera', camera ? 'on' : 'off', camera ? Video : VideoOff],
    ['Microphone', mic, mic === 'on' ? Mic : MicOff],
  ]
  const state = live ? (words[live] ?? live) : recording ? 'Recording' : 'Not live'
  return (
    <div className="now" data-live={live ? 'live' : recording ? 'recording' : ''}>
      <b>{state}</b>
      <span title={'Showing ' + sceneName}>{sceneName}</span>
      {parts.map(([name, value, Icon]) => (
        <Icon key={name} data-is={value} role="img" aria-label={`${name} ${value}`} />
      ))}
    </div>
  )
}
