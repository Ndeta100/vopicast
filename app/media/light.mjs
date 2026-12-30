import { outlineOf } from './person.mjs'

// Lifts a dark camera to a pleasant level by itself. It looks at a tiny copy once a second and
// moves slowly, so the picture never pumps.
const GOAL = 0.42
const MOST = 80
const seen = new WeakMap()

// How much light, from 0 to 100, brings this average brightness (0 to 1) to the goal.
export function lightNeeded(average) {
  if (average >= GOAL) return 0
  const layers = Math.log(1 - GOAL) / Math.log(1 - Math.max(0.02, average)) - 1
  return Math.min(MOST, Math.max(0, layers * 50))
}
export function averageOf(pixels) {
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4)
    sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]
  return sum / (pixels.length / 4) / 255
}
// Brightness of the person when their outline is known, and else mostly of the middle, where the
// face is. A bright wall must not leave a dark face dark.
export function faceLevel(pixels, w, h, outline) {
  let sum = 0,
    all = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const [ax, ay] = [(x + 0.5) / w - 0.5, (y + 0.5) / h - 0.45]
      let weight = Math.exp(-(ax * ax * 22 + ay * ay * 12))
      if (outline) weight *= outline(ax + 0.5, ay + 0.45) + 0.02
      sum += weight * (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2])
      all += weight
    }
  return sum / all / 255
}
const masked = (found) =>
  found &&
  ((x, y) => {
    const size = Math.sqrt(found.mask.length)
    const row = Math.min(size - 1, Math.floor((y / found.part) * size))
    return found.mask[row * size + Math.floor(x * size)] / 255
  })
let small
export function cameraLight(camera, options, now = performance.now()) {
  if (!options.autoLight) return Math.min(100, Number(options.light) || 0)
  if (typeof OffscreenCanvas === 'undefined') return 0
  let state = seen.get(camera)
  if (!state)
    seen.set(camera, (state = { light: 0, goal: 0, looked: -1e9, moved: now, first: true }))
  if (now - state.looked > 1000) {
    state.looked = now
    small ??= new OffscreenCanvas(48, 27).getContext('2d', { willReadFrequently: true })
    small.drawImage(camera, 0, 0, 48, 27)
    const { data } = small.getImageData(0, 0, 48, 27)
    const goal = lightNeeded(faceLevel(data, 48, 27, masked(outlineOf(camera, now))))
    if (state.first || Math.abs(goal - state.goal) > 6) state.goal = goal
    if (state.first) state.light = goal
    state.first = false
  }
  // About three seconds from one level to the next.
  state.light += (state.goal - state.light) * Math.min(1, (now - state.moved) / 1000)
  state.moved = now
  return state.light
}
