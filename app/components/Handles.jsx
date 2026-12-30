import { useEffect, useRef, useState } from 'react'
import { frameOf } from '../media/frame.mjs'
import { snap } from '../media/layouts.mjs'
import { boxesIn, movable, moved, putBack, SIZES, spotAt } from '../media/spots.mjs'

const clamp = (n, low, high) => Math.min(high, Math.max(low, n))
const styleOf = ({ x, y, w, h }, frame) => ({
  left: (x / frame.w) * 100 + '%',
  top: (y / frame.h) * 100 + '%',
  width: (w / frame.w) * 100 + '%',
  height: (h / frame.h) * 100 + '%',
})

// Follows the mouse in the units of the picture, from where it was pressed. The small dot in the
// corner changes the size instead. Pulls gently towards the middle and the edges.
export function useDrag({ canvas, frame, begin, move, lines, setLines, done }) {
  const from = useRef(null)
  const stop = () => {
    if (!from.current) return
    from.current = null
    setLines?.([])
    done?.()
  }
  return {
    onPointerDown(e) {
      if (e.button) return
      from.current = { cx: e.clientX, cy: e.clientY, sizing: !!e.target.dataset.size, ...begin() }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e) {
      if (!from.current) return
      const unit = frame.w / canvas.current.getBoundingClientRect().width
      const { cx, cy, sizing, ...start } = from.current
      const [dx, dy] = [(e.clientX - cx) * unit, (e.clientY - cy) * unit]
      if (sizing || !lines) return move({ start, sizing, dx, dy })
      const { x, y, w, h } = start
      // Holding Alt moves freely.
      const reach = e.altKey ? 0 : 9
      const across = snap(x + dx, w, lines.x, reach)
      const down = snap(y + dy, h, lines.y, reach)
      setLines?.([
        ...(across.line === null ? [] : [{ x: across.line }]),
        ...(down.line === null ? [] : [{ y: down.line }]),
      ])
      move({ start, sizing, dx: across.value - x, dy: down.value - y })
    },
    onPointerUp: stop,
    onLostPointerCapture: stop,
  }
}
export const linesOf = (frame) => ({
  x: [32, frame.w / 2, frame.w - 32],
  y: [frame.top, frame.h / 2, frame.h - frame.bottom],
})
export const Lines = ({ list, frame }) =>
  list.map(({ x, y }) => (
    <i
      key={x === undefined ? 'y' + y : 'x' + x}
      className={'snapLine ' + (x === undefined ? 'flat' : 'upright')}
      style={
        x === undefined ? { top: (y / frame.h) * 100 + '%' } : { left: (x / frame.w) * 100 + '%' }
      }
    />
  ))

function Item({ id, box, canvas, options, update, setLines, hold }) {
  const frame = frameOf(options)
  const put = ({ x, y, w, h, s }) =>
    update((now) => moved(now, id, spotAt(now, { left: x, top: y, w, h, s })))
  const drag = useDrag({
    canvas,
    frame,
    lines: linesOf(frame),
    setLines,
    begin() {
      hold(true)
      return box
    },
    done: () => hold(false),
    move({ start, sizing, dx, dy }) {
      if (!sizing) return put({ ...start, x: start.x + dx, y: start.y + dy })
      const [w, h] = [start.w / start.s, start.h / start.s]
      const s = clamp(Math.max((start.w + dx) / w, (start.h + dy) / h), ...SIZES)
      put({ ...start, w: w * s, h: h * s, s })
    },
  })
  function onKeyDown(e) {
    const step = e.shiftKey ? 20 : 4
    const [dx, dy] =
      {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }[e.key] ?? []
    if (dx === undefined) return
    e.preventDefault()
    put({ ...box, x: box.x + dx, y: box.y + dy })
  }
  return (
    <div
      className="drag item"
      role="group"
      tabIndex={0}
      data-item={id}
      aria-label={movable[id] + '. Drag, or use the arrow keys.'}
      title={movable[id] + ': drag to move, corner to resize, double-click to put back'}
      style={styleOf(box, frame)}
      onDoubleClick={() => update((now) => putBack(now, id))}
      onKeyDown={onKeyDown}
      {...drag}
    >
      <b data-size="1" />
    </div>
  )
}

// A handle over everything that lies on the picture: countdown, goal, links, logo, label and chat.
export function Handles({ canvas, options, update, hold }) {
  const [boxes, setBoxes] = useState({})
  const [lines, setLines] = useState([])
  const latest = useRef(options)
  latest.current = options
  useEffect(() => {
    let frame,
      before = ''
    const follow = () => {
      const now = boxesIn(latest.current)
      const text = JSON.stringify(now)
      if (text !== before) {
        before = text
        setBoxes(now)
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <>
      <Lines list={lines} frame={frameOf(options)} />
      {Object.entries(boxes).map(([id, box]) => (
        <Item key={id} {...{ id, box, canvas, options, update, setLines, hold }} />
      ))}
    </>
  )
}

// What phone apps lay over an upright stream. Only a drawing over the preview; viewers never see it.
export const PhoneView = () => (
  <div className="phoneView" aria-hidden="true">
    <div className="phoneTop">
      <i />
      <span>
        <b />
        <b />
      </span>
      <em>Phone buttons</em>
    </div>
    <div className="phoneBottom">
      <em>Comments and gifts</em>
      <b />
      <b />
      <b />
      <i />
    </div>
  </div>
)
