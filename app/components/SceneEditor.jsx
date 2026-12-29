import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import {
  BringToFront,
  ImagePlus,
  MessageSquare,
  Monitor,
  Sparkles,
  Square,
  Trash2,
  Type,
  Video,
  X,
} from 'lucide-react'
import * as layouts from '../media/layouts.mjs'
import { pictureFor } from '../media/pictures.mjs'
import { palettes } from '../media/slates.mjs'
import { ScenePreview } from './ScenePreview'
import { Segments } from './Segments'

const icons = {
  screen: Monitor,
  camera: Video,
  chat: MessageSquare,
  text: Type,
  box: Square,
  picture: ImagePlus,
}
const shapes = layouts.shapes.map((id) => ({ id, name: id }))
// A picture is shown whole unless it should fill its frame.
const cuts = [
  { id: 'Rounded', name: 'Whole' },
  { id: 'Square', name: 'Fill' },
  { id: 'Circle', name: 'Circle' },
]
const colors = ['#ffffff', '#8eeaff', '#c891ff', '#ff9e56', '#4fd6ae', '#14102a']
const clamp = (n, low, high) => Math.min(high, Math.max(low, n))

function Piece({ piece, index, chosen, choose, change, others, guide, stage }) {
  const { name } = layouts.pieces[piece.kind]
  // Follows the mouse everywhere until the button is let go, however fast it moves.
  function grab(e, corner) {
    if (e.button) return
    e.stopPropagation()
    choose(index)
    const start = { cx: e.clientX, cy: e.clientY, corner, ...piece }
    const move = (event) => drag(event, start)
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      guide({})
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  function drag(e, start) {
    const frame = stage.current.getBoundingClientRect()
    const dx = ((e.clientX - start.cx) / frame.width) * 100
    const dy = ((e.clientY - start.cy) / frame.height) * 100
    const lines = (at, size) => [0, 50, 100, ...others.flatMap((o) => [o[at], o[at] + o[size]])]
    const pull = (value, size, at, length) =>
      e.altKey ? { value, line: null } : layouts.snap(value, size, lines(at, length))
    if (!start.corner) {
      const x = pull(start.x + dx, start.w, 'x', 'w')
      const y = pull(start.y + dy, start.h, 'y', 'h')
      guide({ x: x.line, y: y.line })
      return change(index, {
        x: clamp(x.value, 0, 100 - start.w),
        y: clamp(y.value, 0, 100 - start.h),
      })
    }
    const x = pull(start.x + start.w + dx, 0, 'x', 'w')
    const y = pull(start.y + start.h + dy, 0, 'y', 'h')
    guide({ x: x.line, y: y.line })
    change(index, {
      w: clamp(x.value - start.x, 4, 100 - start.x),
      h: clamp(y.value - start.y, 4, 100 - start.y),
    })
  }
  function press(e) {
    const step = e.shiftKey ? 5 : 1
    const move = {
      ArrowLeft: { x: piece.x - step },
      ArrowRight: { x: piece.x + step },
      ArrowUp: { y: piece.y - step },
      ArrowDown: { y: piece.y + step },
      Delete: null,
    }[e.key]
    if (move === undefined) return
    e.preventDefault()
    change(index, move)
  }
  return (
    <div
      className="piece"
      role="button"
      tabIndex={0}
      aria-label={`${name}${piece.text ? ' ' + piece.text : ''}`}
      aria-pressed={chosen}
      style={{
        left: piece.x + '%',
        top: piece.y + '%',
        width: piece.w + '%',
        height: piece.h + '%',
        borderRadius: piece.shape === 'Circle' ? '50%' : 8,
      }}
      onFocus={() => choose(index)}
      onKeyDown={press}
      onPointerDown={(e) => grab(e, false)}
    >
      {chosen && (
        <i className="corner" title="Drag to resize" onPointerDown={(e) => grab(e, true)} />
      )}
    </div>
  )
}

// Every picture added so far. The same one can be used in several scenes.
function Library({ pictures, show, add, chosen }) {
  const [removing, setRemoving] = useState('')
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
      <button type="button" aria-label="Add a new picture" onClick={add}>
        <ImagePlus />
      </button>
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

// Arrange a scene by dragging. The assistant makes the same kind of scene from a sentence.
export function SceneEditor({
  editor,
  options,
  media,
  active,
  live,
  scene,
  pictures,
  save,
  remove,
  describe,
}) {
  const dialog = useRef(null)
  const file = useRef(null)
  const stage = useRef(null)
  const [draft, setDraft] = useState(null)
  const [at, setAt] = useState(-1)
  const [lines, setLines] = useState({})
  const [sure, setSure] = useState(false)
  const [problem, setProblem] = useState('')
  const [library, setLibrary] = useState(false)
  const saved = options.custom.some(({ id }) => id === draft?.id)
  const starts = options.tall ? layouts.tallTemplates : layouts.templates
  const full = options.custom.length >= layouts.MOST_SCENES
  useImperativeHandle(editor, () => ({
    open(id) {
      const known = layouts.findLayout(options, id)
      let n = options.custom.length + 1
      while (options.custom.some(({ name }) => name === 'My scene ' + n)) n++
      setDraft(
        known ?? { ...starts[0], tall: options.tall, id: layouts.newId(), name: 'My scene ' + n },
      )
      setAt(-1)
      setSure(false)
      setProblem(!known && full ? `You have ${layouts.MOST_SCENES} scenes. Delete one first.` : '')
      dialog.current.showModal()
    },
  }))
  useEffect(() => {
    setSure(false)
    if (at >= 0) setLibrary(false)
  }, [at])

  // A picture removed from the library also leaves the scene being edited.
  const there = pictures.list.map(({ id }) => id).join()
  useEffect(() => {
    if (!draft?.pieces.some(({ picture }) => picture && !there.includes(picture))) return
    put(
      draft.pieces.filter(({ picture }) => !picture || there.includes(picture)),
      -1,
    )
  }, [there])

  const set = (patch) => setDraft((prev) => ({ ...prev, ...patch }))
  const put = (pieces, next = at) => {
    set({ pieces })
    setAt(next)
  }
  function change(index, patch) {
    if (!patch)
      return put(
        draft.pieces.filter((_, i) => i !== index),
        -1,
      )
    setDraft((prev) => ({
      ...prev,
      pieces: prev.pieces.map((piece, i) => {
        if (i !== index) return piece
        const next = { ...piece, ...patch }
        // While typing, a text may be empty for a moment.
        const tidy = layouts.tidyPiece({ ...next, text: next.text || ' .' }, prev.tall)
        return { ...tidy, text: next.text }
      }),
    }))
  }
  function add(kind, picture) {
    const usual = layouts.pieces[kind]
    const [w, h] = draft.tall ? usual.tall : [usual.w, usual.h]
    const piece = layouts.tidyPiece(
      {
        ...{ kind, picture, w, h, x: (100 - w) / 2, y: (100 - h) / 2 },
        text: 'Your text',
        color: kind === 'box' ? '#14102a' : '#ffffff',
      },
      draft.tall,
    )
    put([...draft.pieces, piece], draft.pieces.length)
  }
  // A chosen picture replaces the selected one, or becomes a new piece.
  function show(id) {
    if (draft.pieces[at]?.kind === 'picture') change(at, { picture: id })
    else add('picture', id)
  }
  async function pick([chosen]) {
    const added = chosen && (await pictures.add(chosen))
    if (added) show(added.id)
  }
  function submit(e) {
    e.preventDefault()
    const tidy = layouts.tidyScene(draft)
    if (!tidy) return setProblem('Give your scene a name.')
    if (!tidy.pieces.length) return setProblem('Add something to your scene first.')
    if (options.custom.some(({ id, name }) => id !== tidy.id && layouts.sameName(name, tidy.name)))
      return setProblem('You already have a scene with that name.')
    dialog.current.close()
    save(tidy)
  }
  const piece = draft?.pieces[at]
  const choosing = library || piece?.kind === 'picture'
  function addPicture() {
    setAt(-1)
    if (pictures.list.length) setLibrary(true)
    else file.current.click()
  }
  const onAir = live && scene === draft?.id
  return (
    <dialog ref={dialog} className="editor">
      {draft && (
        <form onSubmit={submit}>
          <div className="line">
            <input
              className="name"
              type="text"
              aria-label="Scene name"
              maxLength={24}
              value={draft.name}
              onChange={(e) => {
                set({ name: e.target.value })
                setProblem('')
              }}
            />
            <button
              type="button"
              className="ask"
              onClick={() => {
                dialog.current.close()
                describe(saved ? draft.name : '')
              }}
            >
              <Sparkles />
              Ask the assistant instead
            </button>
            <button type="button" aria-label="Close editor" onClick={() => dialog.current.close()}>
              <X />
            </button>
          </div>
          <div className="bench">
            <div
              className={draft.tall ? 'canvas tall' : 'canvas'}
              ref={stage}
              onPointerDown={() => setAt(-1)}
            >
              <ScenePreview
                id={draft.id}
                media={media}
                active={active}
                options={{ ...options, custom: [draft] }}
                pictures={pictures.version}
                sharp={3}
                complete
              />
              {draft.pieces.map((item, i) => (
                <Piece
                  key={i}
                  {...{ piece: item, index: i, change, stage }}
                  chosen={i === at}
                  choose={setAt}
                  guide={setLines}
                  others={draft.pieces.filter((_, n) => n !== i)}
                />
              ))}
              {lines.x != null && <b className="guide x" style={{ left: lines.x + '%' }} />}
              {lines.y != null && <b className="guide y" style={{ top: lines.y + '%' }} />}
            </div>
            <div className="tools">
              {!saved && (
                <>
                  <h4>Start from</h4>
                  <div className="chips">
                    {starts.map(({ name, ...rest }) => (
                      <button
                        type="button"
                        key={name}
                        onClick={() => {
                          set(rest)
                          setAt(-1)
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <h4>Add</h4>
              <div className="chips">
                {Object.entries(layouts.pieces).map(([kind, { name }]) => {
                  const Icon = icons[kind]
                  // One of each is enough for everything that comes from outside.
                  const there =
                    !['text', 'box', 'picture'].includes(kind) &&
                    draft.pieces.some((p) => p.kind === kind)
                  return (
                    <button
                      type="button"
                      key={kind}
                      aria-label={'Add ' + name}
                      disabled={there || draft.pieces.length >= layouts.MOST_PIECES}
                      onClick={() => (kind === 'picture' ? addPicture() : add(kind))}
                    >
                      <Icon />
                      {name}
                    </button>
                  )
                })}
              </div>
              <input
                ref={file}
                hidden
                type="file"
                accept="image/*"
                aria-label="Choose picture"
                onChange={(e) => {
                  const files = [...e.target.files]
                  e.target.value = ''
                  pick(files)
                }}
              />
              {choosing && (
                <Library
                  {...{ pictures, show }}
                  add={() => file.current.click()}
                  chosen={piece?.picture}
                />
              )}
              {piece ? (
                <div className="chosen" key={at}>
                  <h4>{layouts.pieces[piece.kind].name}</h4>
                  {piece.kind === 'text' && (
                    <input
                      type="text"
                      aria-label="Words"
                      maxLength={120}
                      value={piece.text}
                      onChange={(e) => change(at, { text: e.target.value })}
                    />
                  )}
                  {['text', 'box'].includes(piece.kind) && (
                    <div className="swatches">
                      {colors.map((color) => (
                        <button
                          type="button"
                          key={color}
                          aria-label={'Color ' + color}
                          aria-pressed={piece.color === color}
                          style={{ background: color }}
                          onClick={() => change(at, { color })}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Any color"
                        value={piece.color}
                        onChange={(e) => change(at, { color: e.target.value })}
                      />
                    </div>
                  )}
                  {!['text', 'chat'].includes(piece.kind) && (
                    <Segments
                      label="Shape"
                      items={piece.kind === 'picture' ? cuts : shapes}
                      value={piece.shape}
                      choose={(shape) => change(at, { shape })}
                    />
                  )}
                  <div className="chips">
                    <button
                      type="button"
                      disabled={at === draft.pieces.length - 1}
                      onClick={() =>
                        put(
                          [...draft.pieces.filter((_, i) => i !== at), piece],
                          draft.pieces.length - 1,
                        )
                      }
                    >
                      <BringToFront />
                      To front
                    </button>
                    <button type="button" onClick={() => change(at, null)}>
                      <Trash2 />
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <p>Drag a piece to move it. Pull its corner to resize it.</p>
              )}
              <h4>Background</h4>
              <div className="chips">
                {layouts.backgrounds.map((name) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={draft.background === name}
                    title={name === 'Blur' ? 'Soft colors of your screen' : name}
                    onClick={() => set({ background: name })}
                  >
                    {palettes[name] && (
                      <i className="swatch" style={{ background: palettes[name][3] }} />
                    )}
                    {name}
                  </button>
                ))}
                <input
                  type="color"
                  aria-label="Background color"
                  value={draft.background.startsWith('#') ? draft.background : '#101828'}
                  onChange={(e) => set({ background: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="row foot">
            {saved && (
              <button
                type="button"
                className="quiet"
                disabled={onAir}
                title={onAir ? 'Viewers see it now' : undefined}
                onClick={() => {
                  if (!sure) return setSure(true)
                  dialog.current.close()
                  remove(draft.id)
                }}
              >
                <Trash2 />
                {sure ? 'Press again to delete' : 'Delete scene'}
              </button>
            )}
            <span role="alert">{problem || (onAir ? 'Viewers see this scene now.' : '')}</span>
            <button type="button" onClick={() => dialog.current.close()}>
              Cancel
            </button>
            <button className="primary" disabled={!saved && full}>
              Save scene
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}
