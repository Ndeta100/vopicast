import { AppWindow, Gamepad2, MessageCircle, Palette, Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { fitting } from '../media/layouts.mjs'
import { kinds, sceneHint, sceneName, sceneOrder } from '../studio/scenes.mjs'
import { ScenePreview } from './ScenePreview'
import { Segments } from './Segments'

const icons = { game: Gamepad2, talk: MessageCircle, show: AppWindow }
const choices = Object.entries(kinds).map(([id, { name }]) => ({ id, name, Icon: icons[id] }))

export function SceneShelf({
  edit,
  create,
  keys,
  setKind,
  pending,
  scene,
  selectScene,
  active,
  media,
  pictures,
  ...rest
}) {
  const { options, live } = rest
  const row = useRef(null)
  const list = [
    ...sceneOrder(options.kind, options.tall).map((id) => [
      id,
      [sceneName(options.kind, id), sceneHint(options.kind, id, options.tall)],
    ]),
    ...fitting(options).map(({ id, name }) => [id, [name, 'Made by you']]),
  ]
  // A scene that was just made can be past the edge.
  useEffect(() => {
    const card = row.current.querySelector('[aria-pressed=true]')
    card?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [scene, options.custom.length])
  return (
    <div className="sceneShelf">
      <div className="line">
        <h2>Scenes</h2>
        {keys && (
          <small className="keys" title="Change scene without leaving your game">
            In a game: <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F1–F{Math.min(9, list.length)}</kbd>
          </small>
        )}
        <Segments
          className="kinds"
          label="What you stream"
          items={choices}
          value={options.kind}
          choose={setKind}
        />
        <button className="theme" onClick={create}>
          <Plus />
          New scene
        </button>
        <button className="theme" onClick={edit}>
          <Palette />
          Customize
        </button>
      </div>
      {/* A new key replays the entrance when the kind of stream changes. */}
      <div className="scenes" key={options.kind} ref={row} style={{ '--cards': list.length }}>
        {list.map(([id, [name, hint]], i) => (
          <button
            key={id}
            data-scene={id}
            disabled={!!pending}
            aria-label={name}
            aria-pressed={scene === id}
            title={i < 9 ? `${name} · press ${i + 1}` : name}
            style={{ '--i': i }}
            onClick={() => selectScene(id)}
          >
            <div className="thumbnail">
              <ScenePreview {...{ id, active, media, options, pictures }} />
              {live === 'Sending' && scene === id ? <b className="onairTag">On air</b> : null}
              {i < 9 && <kbd>{i + 1}</kbd>}
            </div>
            <span>
              {name}
              <small>{hint}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
