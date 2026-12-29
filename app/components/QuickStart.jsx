import { Gamepad2, Video, Presentation } from 'lucide-react'
import { setups } from '../media/platforms.mjs'
const icons = { play: Gamepad2, talk: Video, present: Presentation }
export function QuickStart({ begin, pending }) {
  return (
    <div className="quick" role="group" aria-labelledby="quickTitle">
      <h2 id="quickTitle">What are you making?</h2>
      {Object.entries(setups).map(([id, { name, hint }]) => {
        const Icon = icons[id]
        return (
          <button key={id} disabled={!!pending} onClick={() => begin(id)}>
            <Icon />
            <span>
              {name}
              <small>{hint}</small>
            </span>
          </button>
        )
      })}
    </div>
  )
}
