import { useState, useRef, useImperativeHandle } from 'react'
import { cards, palettes } from '../media/slates.mjs'
import { ScenePreview } from './ScenePreview'
import { Segments } from './Segments'
import { X } from 'lucide-react'

const titles = { intro: 'Opening title', break: 'Break title', end: 'Goodbye title' }
export function SceneDesigner({ design, update, scenes, media, active }) {
  const modal = useRef(null)
  const [draft, setDraft] = useState({})
  const [editing, setEditing] = useState('intro')
  const { theme: themeKey, title: titleKey } = cards[editing]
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
          update(draft)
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
          <ScenePreview id={editing} media={media} active={active} options={draft} sharp={2.5} />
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
