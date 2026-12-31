import { useRef, useState } from 'react'
import { Layers, MessageSquare, Minimize, Pencil, Scan, Smartphone } from 'lucide-react'
import { frameOf, heightOf, splitOf } from '../media/frame.mjs'
import {
  bounds,
  cameraRect,
  cameraRoom,
  fills,
  opened,
  isCard,
  screenBox,
  tallBoxes,
  view,
} from '../media/scene.mjs'
import { Handles, Lines, PhoneView, useDrag } from './Handles'

const clamp = (n) => Math.min(1, Math.max(0, n))

const zoomed = (options, e) =>
  Math.min(3, Math.max(1, Math.round((options.zoom - Math.sign(e.deltaY) * 0.1) * 10) / 10))

// An invisible handle over the small camera: drag to move it, drag its corner to resize it.
function CameraHandle({ canvas, options, update, hold }) {
  const [lines, setLines] = useState([])
  const frame = frameOf(options)
  const room = cameraRoom(options)
  const { left, top, w, h } = bounds(options)
  const drag = useDrag({
    canvas,
    frame,
    setLines,
    lines: { x: [room.x, frame.w / 2, room.x + room.w], y: [room.y, frame.h / 2, room.y + room.h] },
    begin() {
      hold(true)
      return { x: left, y: top, w, h }
    },
    done: () => hold(false),
    move({ start, sizing, dx, dy }) {
      let { w, h } = start
      if (sizing) {
        const size = Math.min(480, Math.max(100, w + Math.max(dx, (dy * w) / h)))
        h = (h * size) / w
        w = size
        dx = dy = 0
      }
      update({
        size: Math.round(w),
        x: clamp((start.x + dx - room.x) / (room.w - w)),
        y: clamp((start.y + dy - room.y) / (room.h - h)),
      })
    },
  })
  return (
    <>
      <Lines list={lines} frame={frame} />
      <div
        className="drag camera"
        title="Drag to move camera, drag the corner to resize, scroll to zoom"
        style={{
          left: (left / frame.w) * 100 + '%',
          top: (top / frame.h) * 100 + '%',
          width: (w / frame.w) * 100 + '%',
          height: (h / frame.h) * 100 + '%',
          borderRadius: options.shape === 'Circle' ? '50%' : '8%',
        }}
        onWheel={(e) => update({ zoom: zoomed(options, e) })}
        {...drag}
      >
        <b data-size="1" />
      </div>
    </>
  )
}

// A camera that fills its part of the picture: drag to choose what viewers see, scroll to zoom.
function FaceHandle({ canvas, media, options, update, box }) {
  const frame = frameOf(options)
  const drag = useDrag({
    canvas,
    frame,
    begin: () => {
      const { camera } = media.current
      return camera ? cameraRect(camera, options, box.w, box.h) : {}
    },
    move({ start, dx, dy }) {
      const { camera } = media.current
      if (!camera || start.dx === undefined) return
      // Moving sideways also grows the picture a little, so the best place is looked up.
      const nearest = (key, side, wanted) => {
        let best = 0.5,
          least = Infinity
        for (let n = 0; n <= 100; n++) {
          const rect = cameraRect(camera, { ...options, [key]: n / 100 }, box.w, box.h)
          const off = Math.abs(rect[side] - wanted)
          if (off < least - 0.01) [best, least] = [n / 100, off]
        }
        return best
      }
      update({
        cameraX: nearest('cameraX', 'dx', start.dx + dx),
        cameraY: nearest('cameraY', 'dy', start.dy + dy),
      })
    },
  })
  return (
    <div
      className="drag whole"
      title="Drag to move yourself, scroll to zoom"
      style={{
        inset: 'auto',
        left: (box.x / frame.w) * 100 + '%',
        top: (box.y / frame.h) * 100 + '%',
        width: (box.w / frame.w) * 100 + '%',
        height: (box.h / frame.h) * 100 + '%',
      }}
      onWheel={(e) => update({ zoom: zoomed(options, e) })}
      {...drag}
    />
  )
}

// The line between the camera and the game in a tall picture.
function SplitHandle({ canvas, options, update }) {
  const frame = frameOf(options)
  const at = splitOf(options)
  const drag = useDrag({
    canvas,
    frame,
    begin: () => ({ at }),
    move: ({ start, dy }) =>
      update({ tallCamera: Math.round(splitOf({ tallCamera: start.at + dy })) }),
  })
  return (
    <div
      className="drag split"
      title="Drag to give yourself or the game more room"
      style={{ top: (at / frame.h) * 100 + '%' }}
      {...drag}
    >
      <b />
    </div>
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
  const whole = filled && opened(options, media.current.screen)
  const { tall } = options
  const [phone, setPhone] = useState(false)
  const [held, hold] = useState(false)
  const { screen } = media.current
  const both = scene === 'mix' && active.camera && active.screen
  const frame = screenBox(options, both, screen)
  const boxes = tall && both ? tallBoxes(options, screen) : null
  const floats = both && (!tall || boxes.floats)
  // The camera fills the picture, or its own part of a tall one.
  const alone = active.camera && !own && (scene === 'camera' || (scene === 'mix' && !active.screen))
  const face = alone ? { x: 0, y: 0, w: frameOf(options).w, h: frameOf(options).h } : null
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
            <button
              onClick={() =>
                // Opened by itself, so only a fixed choice brings the filled picture back.
                update(
                  whole ? { fill: true, screenSides: 0 } : { fill: !filled, screenSides: null },
                )
              }
            >
              <Scan />
              {filled && !whole ? 'Show whole screen' : 'Fill the picture'}
            </button>
          )}
          {tall && (
            <button
              aria-pressed={phone}
              title="Shows where TikTok and other apps put their buttons and comments. Only you see it."
              onClick={() => setPhone(!phone)}
            >
              <MessageSquare />
              Phone view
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
          {(face || (boxes && !floats)) && (
            <FaceHandle {...{ canvas, media, options, update }} box={face ?? boxes.camera} />
          )}
          {floats && <CameraHandle {...{ canvas, options, update, hold }} />}
          {boxes?.split && <SplitHandle {...{ canvas, options, update }} />}
          {tall && (phone || held) && <PhoneView />}
          <Handles {...{ canvas, options, update, hold }} />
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
