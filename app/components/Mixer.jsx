import { AudioLines } from 'lucide-react'
import { Channel } from './Channel'

export function Mixer({ active, card, muted, setMuted, options, update, mixer }) {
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
        />
      ))}
      {card && <div className="mutedNote">Microphone and PC sound are off in this scene</div>}
    </div>
  )
}
