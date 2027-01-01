import { AudioLines } from 'lucide-react'
import { Channel } from './Channel'

// Which microphone viewers hear, because Windows decides that unless someone chose one.
function InUse({ mic, pending, use }) {
  return (
    <div className="inUse">
      <small title={mic.name}>{mic.name}</small>
      {mic.camera && (
        <p role="status">
          This one is in your webcam, so it also hears your room. A headset sounds clearer.
        </p>
      )}
      {mic.better && (
        <button disabled={!!pending} onClick={() => use(mic.better.deviceId)}>
          Use {mic.better.name}
        </button>
      )}
    </div>
  )
}

export function Mixer({ active, card, muted, setMuted, options, update, mixer, sources }) {
  return (
    <div className="panel mixer">
      <div className="line">
        <h2>Audio mixer</h2>
        <AudioLines />
      </div>
      {['mic', 'screen'].map((id) => (
        <Channel
          key={id}
          id={id}
          enabled={id === 'mic' ? active.mic : active.sound}
          locked={card}
          muted={muted[id]}
          level={options[id]}
          mixer={mixer}
          onMute={() => setMuted({ ...muted, [id]: !muted[id] })}
          onLevel={(value) => update({ [id]: value })}
        >
          {id === 'mic' && sources.mic && (
            <InUse mic={sources.mic} pending={sources.pending} use={sources.useMic} />
          )}
        </Channel>
      ))}
      {card && <div className="mutedNote">Microphone and PC sound are off in this scene</div>}
    </div>
  )
}
