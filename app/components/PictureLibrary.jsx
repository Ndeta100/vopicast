import { useEffect, useRef, useState } from 'react'
import { Clapperboard, ImagePlus, X } from 'lucide-react'
import { pictureFor, pictureMoves } from '../media/pictures.mjs'

// Stills, animations and short videos without sound.
export const files = 'image/*,video/mp4,video/webm'

// Every picture added so far. The same one can be used in several scenes and on title cards.
export function PictureLibrary({ pictures, show, chosen }) {
  const [removing, setRemoving] = useState('')
  const input = useRef(null)
  return (
    <div className="library">
      {pictures.list.map(({ id, name }) => (
        <div key={id}>
          <button
            type="button"
            title={name}
            aria-label={'Use ' + name}
            aria-pressed={id === chosen}
            onClick={() => show(id)}
          >
            <Thumb id={id} version={pictures.version} />
          </button>
          {pictureMoves(id) && (
            <span className="moves" title="Moves">
              <Clapperboard />
            </span>
          )}
          <button
            type="button"
            className="drop"
            aria-label={
              removing === id ? 'Press again to remove from all scenes' : 'Remove ' + name
            }
            title={removing === id ? 'Press again to remove from all scenes' : 'Remove'}
            data-sure={removing === id || undefined}
            onBlur={() => setRemoving('')}
            onClick={() => (removing === id ? pictures.remove(id) : setRemoving(id))}
          >
            <X />
          </button>
        </div>
      ))}
      <button
        type="button"
        aria-label="Add a new picture"
        title="A picture, GIF or short video"
        onClick={() => input.current.click()}
      >
        <ImagePlus />
      </button>
      <input
        ref={input}
        hidden
        type="file"
        accept={files}
        aria-label="Add a picture or animation"
        onChange={async (e) => {
          const [file] = e.target.files
          e.target.value = ''
          const added = file && (await pictures.add(file))
          if (added) show(added.id)
        }}
      />
    </div>
  )
}
function Thumb({ id, version }) {
  const ref = useRef(null)
  useEffect(() => {
    const picture = pictureFor(id)
    if (!picture) return
    const { width, height } = ref.current
    const g = ref.current.getContext('2d')
    const s = Math.min(width / picture.width, height / picture.height)
    const [w, h] = [picture.width * s, picture.height * s]
    g.clearRect(0, 0, width, height)
    g.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h)
  }, [id, version])
  return <canvas ref={ref} width={112} height={72} aria-hidden="true" />
}
