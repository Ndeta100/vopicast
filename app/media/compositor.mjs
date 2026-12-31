import { frameOf } from './frame.mjs'
import { findLayout, sourcesOf } from './layouts.mjs'
import { isCard, paint, sceneMoves } from './scene.mjs'
import { chooseTransition, lengthOf, paintTransition } from './transitions.mjs'
import { widgetsMove } from './widgets.mjs'

// Scenes melt into each other. The last picture is kept once, on the graphics card.
// Outside a stream or recording, 30 pictures a second are plenty for a title card that moves.
const CALM = 1000 / 30
const melting = new WeakMap()
function remember(canvas, options) {
  const { scene } = options
  if (!melting.has(canvas))
    melting.set(canvas, { shown: '', before: null, from: 0, kind: 'Cut', time: 0 })
  const melt = melting.get(canvas)
  if (melt.shown && melt.shown !== scene && typeof OffscreenCanvas !== 'undefined') {
    melt.kind = chooseTransition(melt.shown, scene, options)
    melt.time = lengthOf(melt.kind)
    melt.before ??= new OffscreenCanvas(canvas.width, canvas.height)
    if (melt.before.width !== canvas.width)
      Object.assign(melt.before, { width: canvas.width, height: canvas.height })
    melt.before.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0)
    melt.from = performance.now()
  }
  melt.shown = scene
  return melt
}

// Decides which source pictures to draw. Screens rarely run at a multiple of the stream's rate, so
// pictures arrive early and late by turns. Dropping an early one would leave a hole in the stream.
export function createPace(period) {
  let target = 0
  return (now) => {
    // One picture ahead is fine: the encoder gives it the next free place.
    if (now + period + 1 < target) return false
    target = target && now - target < period ? target + period : now + period
    return true
  }
}

// Follow the video source instead of sampling it with an independent timer.
// The watchdog takes over when a source is slower than the target, such as a still slide.
export function renderProgram(canvas, media, options, width, fps, output, drawn, overlay) {
  // Always on the graphics card. Elsewhere the encoder would add contrast to the picture.
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: false })
  const fade = remember(canvas, options)
  const frame = frameOf(options)
  ctx.setTransform(width / frame.w, 0, 0, width / frame.w, 0, 0)
  const layout = findLayout(options, options.scene)
  const source = isCard(options.scene)
    ? null
    : layout
      ? sourcesOf(layout)
          .map((id) => media[id])
          .find(Boolean)
      : options.scene === 'camera'
        ? media.camera
        : media.screen || media.camera
  const period = output || source ? 1000 / fps : Math.max(CALM, 1000 / fps)
  let last = 0,
    callback,
    watchdog
  function draw() {
    paint(ctx, media, options, overlay)
    const age = performance.now() - fade.from
    if (age < fade.time)
      paintTransition(ctx, fade.before, fade.kind, age / fade.time, frame, options.theme)
    drawn?.()
    last = performance.now()
  }
  draw()
  // A window nobody can see does not need a moving card.
  const moves = overlay?.moving || widgetsMove(options) || (!options.resting && sceneMoves(options))
  if (!output && !source && !moves) {
    // A still card only needs drawing until the change has finished.
    if (performance.now() - fade.from >= fade.time) return
    const melt = setInterval(() => {
      if (performance.now() - fade.from >= fade.time) clearInterval(melt)
      draw()
    }, period)
    return () => clearInterval(melt)
  }
  if (source?.requestVideoFrameCallback) {
    const due = createPace(period)
    let previous,
      misses = 0
    function next(now) {
      if (previous !== undefined && now - previous <= period * 1.6) misses = 0
      previous = now
      // One late frame is jitter. Repeated misses mean the watchdog sets the pace.
      if (misses < 2 && due(now)) draw()
      callback = source.requestVideoFrameCallback(next)
    }
    callback = source.requestVideoFrameCallback(next)
    watchdog = setInterval(() => {
      if (performance.now() - last > period * (misses < 2 ? 1.6 : 0.5)) {
        misses++
        draw()
      }
    }, period)
  } else watchdog = setInterval(draw, period)
  return () => {
    clearInterval(watchdog)
    if (callback !== undefined) source.cancelVideoFrameCallback(callback)
  }
}
