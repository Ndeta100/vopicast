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
let small
export function cameraLight(camera, options, now = performance.now()) {
  if (!options.autoLight) return Math.min(100, Number(options.light) || 0)
  if (typeof OffscreenCanvas === 'undefined') return 0
  let state = seen.get(camera)
  if (!state)
    seen.set(camera, (state = { light: 0, goal: 0, looked: -1e9, moved: now, first: true }))
  if (now - state.looked > 1000) {
    state.looked = now
    small ??= new OffscreenCanvas(32, 18).getContext('2d', { willReadFrequently: true })
    // The middle matters most. That is where the face is.
    const { videoWidth: w, videoHeight: h } = camera
    small.drawImage(camera, w * 0.2, h * 0.1, w * 0.6, h * 0.8, 0, 0, 32, 18)
    const goal = lightNeeded(averageOf(small.getImageData(0, 0, 32, 18).data))
    if (state.first || Math.abs(goal - state.goal) > 6) state.goal = goal
    if (state.first) state.light = goal
    state.first = false
  }
  // About three seconds from one level to the next.
  state.light += (state.goal - state.light) * Math.min(1, (now - state.moved) / 1000)
  state.moved = now
  return state.light
}
