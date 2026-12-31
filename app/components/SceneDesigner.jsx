import { useEffect, useState, useRef, useImperativeHandle } from 'react'
import { cards, palettes } from '../media/slates.mjs'
import { PictureLibrary } from './PictureLibrary'
import { ScenePreview } from './ScenePreview'
import { Segments } from './Segments'
import { X } from 'lucide-react'

const titles = { intro: 'Opening title', break: 'Break title', end: 'Goodbye title' }
export function SceneDesigner({ design, update, scenes, media, active, pictures }) {
  const modal = useRef(null)
  const [draft, setDraft] = useState({})
  const [editing, setEditing] = useState('intro')
  const { theme: themeKey, title: titleKey, picture: pictureKey } = cards[editing]
  const change = (patch) => setDraft((now) => ({ ...now, ...patch }))
  // A picture removed from the library also leaves the draft.
  useEffect(() => {
    const gone = Object.values(cards).filter(
      ({ picture }) => draft[picture] && !pictures.list.some(({ id }) => id === draft[picture]),
    )
    if (gone.length) change(Object.fromEntries(gone.map(({ picture }) => [picture, ''])))
  }, [pictures.list])
  useImperativeHandle(
    design,
    () => ({
      openEditor(scene, options) {
        setEditing(cards[scene] ? scene : 'intro')
        setDraft(options)
        modal.current.showModal()
      },
    }),
    [],
  )
  return (
    <dialog ref={modal}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          // Only what this window changes. Pictures may have been added or removed meanwhile.
          const keys = Object.values(cards).flatMap((card) => [
            card.title,
            card.theme,
            card.picture,
          ])
          update(
            Object.fromEntries(
              [...keys, 'brand', 'tagline', 'cardMotion'].map((key) => [key, draft[key]]),
            ),
          )
          modal.current.close()
        }}
      >
        <div className="line">
          <h2>Scene design</h2>
          <button type="button" aria-label="Close designer" onClick={() => modal.current.close()}>
            <X />
          </button>
        </div>
        <Segments
          label="Scene to design"
          items={Object.keys(cards).map((id) => ({ id, name: scenes[id] }))}
          value={editing}
          choose={setEditing}
        />
        <div className="demo">
          <ScenePreview
            id={editing}
            media={media}
            active={active}
            options={draft}
            sharp={2.5}
            pictures={pictures.version}
            lively
          />
        </div>
        <div className="row">
          {Object.entries(palettes).map(([name, colors]) => (
            <button
              type="button"
              key={name}
              onClick={() => setDraft({ ...draft, [themeKey]: name })}
              aria-pressed={draft[themeKey] === name}
            >
              <i className="swatch" style={{ background: colors[3] }} />
              {name}
            </button>
          ))}
        </div>
        <h4>Your own background</h4>
        <PictureLibrary
          pictures={pictures}
          chosen={draft[pictureKey]}
          show={(id) => change({ [pictureKey]: draft[pictureKey] === id ? '' : id })}
        />
        <label>
          <input
            type="checkbox"
            checked={!!draft.cardMotion}
            onChange={(e) => change({ cardMotion: e.target.checked })}
          />{' '}
          Move the built-in backgrounds gently
        </label>
        {[
          ['brand', 'Channel name', 28],
          [titleKey, titles[editing], 26],
          ...(editing === 'intro' ? [['tagline', 'Subtitle', 60]] : []),
        ].map(([key, label, max]) => (
          <label key={key}>
            {label}
            <input
              type="text"
              maxLength={max}
              value={draft[key] || ''}
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
            />
          </label>
        ))}
        <div className="row">
          <button type="button" onClick={() => modal.current.close()}>
            Cancel
          </button>
          <button className="primary">Apply changes</button>
        </div>
      </form>
    </dialog>
  )
}
