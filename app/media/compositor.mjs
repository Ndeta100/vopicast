import { frameOf } from './frame.mjs'
import { findLayout, sourcesOf } from './layouts.mjs'
import { isCard, paint } from './scene.mjs'
import { widgetsMove } from './widgets.mjs'

// Scenes melt into each other. The last picture is kept once, on the graphics card.
const FADE = 260
const melting = new WeakMap()
function remember(canvas, scene) {
  if (!melting.has(canvas)) melting.set(canvas, { shown: '', before: null, from: -FADE })
  const melt = melting.get(canvas)
  if (melt.shown && melt.shown !== scene && typeof OffscreenCanvas !== 'undefined') {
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
  const fade = remember(canvas, options.scene)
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
  const period = 1000 / fps
  let last = 0,
    callback,
    watchdog
  function draw() {
    paint(ctx, media, options, overlay)
    const age = performance.now() - fade.from
    if (age < FADE) {
      ctx.globalAlpha = 1 - age / FADE
      ctx.drawImage(fade.before, 0, 0, frame.w, frame.h)
      ctx.globalAlpha = 1
    }
    drawn?.()
    last = performance.now()
  }
  draw()
  if (!output && !source && !overlay?.moving && !widgetsMove(options)) {
    // A still card only needs drawing until the change has finished.
    if (performance.now() - fade.from >= FADE) return
    const melt = setInterval(() => {
      if (performance.now() - fade.from >= FADE) clearInterval(melt)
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
