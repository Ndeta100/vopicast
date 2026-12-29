import { useRef } from 'react'
import { Layers, Minimize, Pencil, Scan, Smartphone } from 'lucide-react'
import { frameOf, heightOf } from '../media/frame.mjs'
import { bounds, fills, isCard, screenBox, view } from '../media/scene.mjs'

const clamp = (n) => Math.min(1, Math.max(0, n))

// An invisible handle over the camera, so it can be dragged on the picture itself.
function CameraHandle({ canvas, options, update }) {
  const from = useRef(null)
  const { left, top, w, h } = bounds(options)
  function move(e) {
    if (!from.current) return
    const box = canvas.current.getBoundingClientRect()
    const { cx, cy, x, y } = from.current
    update({
      x: clamp(x + ((e.clientX - cx) * 1280) / box.width / (1240 - w)),
      y: clamp(y + ((e.clientY - cy) * 720) / box.height / (680 - h)),
    })
  }
  return (
    <div
      className="drag"
      title="Drag to move camera"
      style={{
        left: left / 12.8 + '%',
        top: top / 7.2 + '%',
        width: w / 12.8 + '%',
        height: h / 7.2 + '%',
        borderRadius: options.shape === 'Circle' ? '50%' : '8%',
      }}
      onPointerDown={(e) => {
        from.current = { cx: e.clientX, cy: e.clientY, x: options.x, y: options.y }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={move}
      onLostPointerCapture={() => (from.current = null)}
    />
  )
}

// A picture larger than the frame can be moved with the mouse, to choose which part viewers see.
function ScreenHandle({ canvas, media, options, update, frame }) {
  const from = useRef(null)
  function move(e) {
    const screen = media.current.screen
    if (!from.current || !screen) return
    const box = canvas.current.getBoundingClientRect()
    const { w, h } = view(screen, options, frame)
    const unit = frameOf(options).w / box.width
    const { cx, cy, x, y } = from.current
    const shift = (moved, size, room) => (size > room + 1 ? (moved * unit) / (size - room) : 0)
    update({
      screenX: clamp(x - shift(e.clientX - cx, w, frame.w)),
      screenY: clamp(y - shift(e.clientY - cy, h, frame.h)),
    })
  }
  return (
    <div
      className="drag whole"
      title="Drag to choose the part viewers see"
      onPointerDown={(e) => {
        from.current = { cx: e.clientX, cy: e.clientY, x: options.screenX, y: options.screenY }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={move}
      onLostPointerCapture={() => (from.current = null)}
    />
  )
}

export function Stage({
  canvas,
  media,
  width,
  scene,
  options,
  update,
  active,
  live,
  focus,
  setFocus,
  edit,
  note,
  name,
  own,
  setTall,
  phase,
  children,
}) {
  const card = isCard(scene)
  const filled = fills(options, media.current.screen)
  const { tall } = options
  const frame = screenBox(options, scene === 'mix' && active.camera)
  const showsScreen = !own || own.pieces.some(({ kind }) => kind === 'screen')
  return (
    <>
      <div className="program">
        <div className="line">
          <Layers /> {name}
        </div>
        <div className="row">
          {card || own ? (
            <button onClick={edit}>
              <Pencil />
              Edit scene
            </button>
          ) : (
            <button aria-pressed={options.lower} onClick={() => update({ lower: !options.lower })}>
              <Pencil />
              Channel label
            </button>
          )}
          {!card && active.screen && scene !== 'camera' && showsScreen && (
            <button onClick={() => update({ fill: !filled })}>
              <Scan />
              {filled ? 'Show whole screen' : 'Fill the picture'}
            </button>
          )}
          <button
            aria-pressed={tall}
            disabled={!!phase}
            title="An upright picture for TikTok and other phone apps"
            onClick={() => setTall(!tall)}
          >
            <Smartphone />
            Tall picture
          </button>
        </div>
      </div>
      <div className="work">
        <div className={'stage' + (tall ? ' tall' : '') + (live === 'Sending' ? ' onair' : '')}>
          <canvas width={width} height={heightOf(width)} ref={canvas} />
          {['mix', 'screen'].includes(scene) &&
            active.screen &&
            (filled || options.screenZoom > 1 || tall) && (
              <ScreenHandle {...{ canvas, media, options, update, frame }} />
            )}
          {scene === 'mix' && !tall && active.camera && active.screen && (
            <CameraHandle {...{ canvas, options, update }} />
          )}
          <button
            className="expand"
            aria-label={focus ? 'Show controls' : 'Focus preview'}
            onClick={() => setFocus(!focus)}
          >
            {focus ? <Minimize /> : <Scan />}
          </button>
          {!tall && note}
        </div>
        {tall && note}
        {children}
      </div>
    </>
  )
}
