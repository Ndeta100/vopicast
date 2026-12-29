import { useEffect, useRef } from 'react'
import {
  Camera,
  Check,
  CircleAlert,
  Clapperboard,
  Image,
  Mic,
  Monitor,
  Music,
  PanelsTopLeft,
  Radio,
  SlidersHorizontal,
  Volume2,
  FileText,
} from 'lucide-react'
import { samples } from '../media/samples.mjs'
import { isCard, paint } from '../media/scene.mjs'

export const icons = {
  camera: Camera,
  microphone: Mic,
  screen: Monitor,
  sound: Volume2,
  system_audio: Volume2,
  music: Music,
  scene: Clapperboard,
  setting: SlidersHorizontal,
  output: Radio,
  page: FileText,
  picture: Image,
  panel: PanelsTopLeft,
}

// A still of the scene as it looks right now. Drawn once, so a long conversation costs nothing.
function Still({ name, studio }) {
  const ref = useRef(null)
  useEffect(() => {
    // The studio takes a moment to take over what the assistant just changed.
    const timer = setTimeout(() => {
      const { options, scene, media } = studio()
      const id = options.custom.find((own) => own.name === name)?.id ?? scene
      const ctx = ref.current.getContext('2d')
      ctx.setTransform(0.25, 0, 0, 0.25, 0, 0)
      const pictures = isCard(id) ? media.current : { ...samples(options.kind), ...media.current }
      paint(ctx, pictures, { ...options, scene: id })
      ref.current.classList.add('drawn')
    }, 90)
    return () => clearTimeout(timer)
  }, [name, studio])
  return <canvas ref={ref} width={320} height={180} aria-hidden="true" />
}

// The thumbnail that was just made. Copied, because the studio drops its own when a new one comes.
function Thumbnail({ studio }) {
  const ref = useRef(null)
  useEffect(() => {
    const timer = setTimeout(async () => {
      const file = studio().youtube.thumbnail
      const picture =
        file && (await createImageBitmap(file, { resizeWidth: 320 }).catch(() => null))
      if (!picture || !ref.current) return
      ref.current.getContext('2d').drawImage(picture, 0, 0, 320, 180)
      picture.close()
      ref.current.classList.add('drawn')
    }, 90)
    return () => clearTimeout(timer)
  }, [studio])
  return <canvas ref={ref} width={320} height={180} aria-hidden="true" />
}

export function ActionCard({ line: { card, state, note }, studio }) {
  const Icon = icons[card.icon] ?? SlidersHorizontal
  const failed = state === 'failed'
  const done = state === 'done'
  return (
    <li className="action" data-state={state}>
      <span className={card.off ? 'glyph off' : 'glyph'}>
        <Icon />
      </span>
      <span className="what">
        {done ? card.done : failed ? card.subject : card.doing}
        {failed ? <small>{note}</small> : done && card.detail && <small>{card.detail}</small>}
      </span>
      {done && card.value && <output>{card.value}</output>}
      {done && card.scene && <Still name={card.scene} studio={studio} />}
      {done && card.picture && <Thumbnail studio={studio} />}
      {done ? (
        !card.scene && !card.picture && <Check className="mark" />
      ) : failed ? (
        <CircleAlert className="mark" />
      ) : (
        <i className="spin" />
      )}
    </li>
  )
}
