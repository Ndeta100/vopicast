import { frameOf } from './frame.mjs'

// Where people dragged the things on their picture. x and y go from 0 to 1 over the free room, so
// something at the right edge stays there when its words get longer. s is its size, 1 is usual.
// The wide and the tall picture each remember their own places.
const EDGE = 12
export const movable = {
  timer: 'Countdown',
  goal: 'Goal',
  latest: 'Latest supporter',
  links: 'My links',
  logo: 'Logo',
  label: 'Channel label',
  chat: 'Chat',
}
export const SIZES = [0.6, 2.5]
const shapeOf = (options) => (options.tall ? 'tall' : 'wide')
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n))

export const spotOf = (options, id) => options.spots?.[shapeOf(options)]?.[id]

// The box of something that was moved, or null while Vopicast places it.
export function placed(options, id, width, height) {
  const spot = spotOf(options, id)
  if (!spot) return null
  const frame = frameOf(options)
  const s = Math.min(spot.s, (frame.w - 2 * EDGE) / width, (frame.h - 2 * EDGE) / height)
  const [w, h] = [width * s, height * s]
  return {
    x: EDGE + spot.x * (frame.w - 2 * EDGE - w),
    y: EDGE + spot.y * (frame.h - 2 * EDGE - h),
    w,
    h,
    s,
  }
}
// The other way around: what to remember for something whose corner is dragged to left, top.
export function spotAt(options, { left, top, w, h, s }) {
  const frame = frameOf(options)
  const part = (at, room) => (room > 1 ? clamp((at - EDGE) / room) : 0.5)
  return {
    x: part(left, frame.w - 2 * EDGE - w),
    y: part(top, frame.h - 2 * EDGE - h),
    s: clamp(s, ...SIZES),
  }
}
const change = (options, edit) => {
  const shape = shapeOf(options)
  const mine = { ...options.spots?.[shape] }
  edit(mine)
  return { spots: { ...options.spots, [shape]: mine } }
}
export const moved = (options, id, spot) => change(options, (mine) => (mine[id] = spot))
export const putBack = (options, id) => change(options, (mine) => delete mine[id])

// Choosing a corner from a list also ends the place it was dragged to.
export function settle(options, patch) {
  const ids = Object.keys(movable).filter((id) => id + 'Place' in patch || id + 'Corner' in patch)
  return ids.reduce((all, id) => ({ ...all, ...putBack({ ...options, ...all }, id) }), patch)
}

export function tidySpots(saved) {
  const result = { wide: {}, tall: {} }
  for (const shape of Object.keys(result))
    for (const id of Object.keys(movable)) {
      const spot = saved?.[shape]?.[id]
      if (![spot?.x, spot?.y, spot?.s].every(Number.isFinite)) continue
      result[shape][id] = { x: clamp(spot.x), y: clamp(spot.y), s: clamp(spot.s, ...SIZES) }
    }
  return result
}

// Where everything was drawn last, so the mouse can take hold of it.
const drawn = { wide: {}, tall: {} }
let list = null
export function beginBoxes(options) {
  list = options.still ? null : {}
}
export function noteBox(id, x, y, w, h, s = 1) {
  if (list) list[id] = { x, y, w, h, s }
}
export function endBoxes(options) {
  if (list) drawn[shapeOf(options)] = list
  list = null
}
export const boxesIn = (options) => drawn[shapeOf(options)]
