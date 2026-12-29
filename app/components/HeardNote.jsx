import { MicOff } from 'lucide-react'
import { isCard } from '../media/scene.mjs'
import { mainScene, sceneName } from '../studio/scenes.mjs'

// Sits on the picture while live or recording whenever nobody can hear you, with the way out.
export function HeardNote({ scene, kind, active, muted, selectScene, unmute, turnOn, pending }) {
  const main = mainScene(kind)
  const [text, label, fix] = isCard(scene)
    ? [
        `Nobody can hear you on this scene`,
        `Show ${sceneName(kind, main)}`,
        () => selectScene(main),
      ]
    : !active.mic
      ? ['Your microphone is off', 'Turn on', turnOn]
      : muted
        ? ['You are muted', 'Unmute', unmute]
        : []
  if (!text) return null
  return (
    <div className="heard" role="status">
      <MicOff />
      {text}
      <button disabled={!!pending} onClick={fix}>
        {label}
      </button>
    </div>
  )
}
