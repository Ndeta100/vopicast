// Zooms in on the mouse, so viewers can read small words on a large screen. One key turns it on and
// off. The picture stands still while the mouse moves near its middle, because nobody can read
// something that keeps moving.
const EASE = 350
// How far from the middle the mouse may go before the picture follows, as a share of what shows.
const CALM = 0.3
const FOLLOW = 160

export const createCloseup = () => ({ on: false, level: 0, x: 0.5, y: 0.5, mouse: null, time: 0 })

export function point(closeup, mouse) {
  closeup.mouse = mouse
  // Starts at the mouse instead of travelling there.
  if (mouse && !closeup.level) Object.assign(closeup, { x: mouse.x, y: mouse.y })
}

// Half of the screen fills the picture. That is at least full size on every usual monitor.
function closer(rect, screen, box) {
  const whole = Math.min(box.w / screen.videoWidth, box.h / screen.videoHeight)
  const s = Math.max(whole * 2, (rect.w / screen.videoWidth) * 1.5)
  return { w: screen.videoWidth * s, h: screen.videoHeight * s }
}
const keep = (value, half) => (half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, value)))

// Where the screen lands now, on the way from its usual place to the close one and back.
export function closeUp(closeup, rect, screen, box, now = performance.now()) {
  const passed = Math.min(100, Math.max(0, now - closeup.time))
  closeup.time = now
  const step = passed / EASE
  closeup.level = Math.min(1, Math.max(0, closeup.level + (closeup.on ? step : -step)))
  if (!closeup.level) return rect
  const big = closer(rect, screen, box)
  for (const [axis, half] of [
    ['x', box.w / big.w / 2],
    ['y', box.h / big.h / 2],
  ]) {
    const mouse = closeup.mouse?.[axis] ?? closeup[axis]
    const calm = half * 2 * CALM
    const at = keep(closeup[axis], half)
    const wanted = keep(Math.min(mouse + calm, Math.max(mouse - calm, at)), half)
    closeup[axis] = at + (wanted - at) * (1 - Math.exp(-passed / FOLLOW))
  }
  const way = closeup.level * closeup.level * (3 - 2 * closeup.level)
  const mix = (from, to) => from + (to - from) * way
  return {
    x: mix(rect.x, box.x + box.w / 2 - closeup.x * big.w),
    y: mix(rect.y, box.y + box.h / 2 - closeup.y * big.h),
    w: mix(rect.w, big.w),
    h: mix(rect.h, big.h),
  }
}
