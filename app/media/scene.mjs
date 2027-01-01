import { findLayout, fitWords } from './layouts.mjs'
import { closeUp } from './closeup.mjs'
import { composite } from './d3d.mjs'
import { needNow } from './edges.mjs'
import { frameOf, splitOf } from './frame.mjs'
import { beginBoxes, endBoxes, noteBox, placed } from './spots.mjs'
import { cameraLight } from './light.mjs'
import { dress } from './look.mjs'
import { motionAt } from './motion.mjs'
import { pictureFor, pictureMoves } from './pictures.mjs'
import { paintOverlay } from './overlay.mjs'
import { cards, paintBackdrop, paintSlate, palettes } from './slates.mjs'

export const isCard = (scene) => Object.hasOwn(cards, scene)
// The room a small camera can move in. In a tall picture it stays clear of what phones cover.
export const cameraRoom = ({ tall }) =>
  tall ? { x: 20, y: 140, w: 680, h: 850 } : { x: 20, y: 20, w: 1240, h: 680 }
export function bounds({ x, y, size, shape, tall }) {
  const room = cameraRoom({ tall })
  const w = size,
    h = shape === 'Wide' ? (w * 9) / 16 : w
  return { left: room.x + x * (room.w - w), top: room.y + y * (room.h - h), w, h }
}
// A lost source only changes the scene when viewers would otherwise see nothing.
export function sceneAfterLoss(lost, scene, remaining, live) {
  if (isCard(scene) || lost === 'mic') return scene
  if (scene === lost || !remaining) return live ? 'break' : 'intro'
  return scene
}
// A dressed picture has its light already.
const lightOf = (camera, options) => (camera.dressed ? 0 : cameraLight(camera, options))
export const frameLine = (options) =>
  options.frameColor === 'none' || !(options.frameWidth ?? 7)
    ? null
    : {
        color:
          !options.frameColor || options.frameColor === 'theme'
            ? palettes[options.theme || 'Tide'][3]
            : options.frameColor,
        width: options.frameWidth ?? 7,
      }
export function paint(ctx, source, options, overlay) {
  const camera = source.camera && dress(source.camera, options)
  const media = camera === source.camera ? source : { ...source, camera }
  if (overlay) beginBoxes(options)
  // Previews come without an overlay, so they show where chat will be.
  paintScene(ctx, media, options, !overlay)
  if (overlay) {
    const { screen } = media
    const faceTop =
      options.tall &&
      options.scene === 'mix' &&
      !!camera?.videoWidth &&
      !!screen?.videoWidth &&
      !!tallBoxes(options, screen).split
    paintOverlay(ctx, { ...options, faceTop }, overlay)
    endBoxes(options)
  }
}
// Tall: the camera on top and the game below it, down to the lower edge. A screen that has to stay
// whole is wide and low, so it goes on top and the camera gets all the rest. Or the game fills
// everything and the camera floats over it.
export function tallBoxes(options, screen) {
  const all = { x: 0, y: 0, w: 720, h: 1280 }
  if (options.tallLayout === 'float') {
    const { left: x, top: y, w, h } = bounds(options)
    return { game: all, camera: { x, y, w, h }, floats: true }
  }
  const upper = (h) => ({ ...all, h })
  const lower = (y) => ({ ...all, y, h: 1280 - y })
  if (!screen?.videoWidth || fills(options, screen)) {
    const line = splitOf(options)
    return { camera: upper(line), game: lower(line), split: true }
  }
  const h = Math.min(880, Math.round((720 * screen.videoHeight) / screen.videoWidth))
  return { game: upper(h), camera: lower(h) }
}
export function screenBox(options, withCamera, screen) {
  if (!options.tall) return { x: 0, y: 0, w: 1280, h: 720 }
  if (withCamera) return tallBoxes(options, screen).game
  return { x: 0, y: 0, w: 720, h: 1280 }
}
// Side by side: a large frame for the screen, and a column for the camera with chat below it.
export const DUO = { x: 32, y: 130, w: 816, h: 459 }
export const COLUMN = { x: 868, y: 130, w: 380, h: 459 }
export const CAMERA_WITH_CHAT = 214

export const isWide = (screen) => screen?.videoWidth / screen?.videoHeight > 2
// Until someone chooses, a very wide screen fills the picture, because bars look like a mistake.
// Its sides are cut, and dragging chooses the part. So does the screen of most laptops, which is a
// little taller than a stream. A single window stays whole, and so do upright and square screens,
// where too much would be lost. In a tall picture only games are cut.
const isTallish = ({ whole, videoWidth, videoHeight }) =>
  !!whole && videoWidth / videoHeight >= 1.49 && videoWidth / videoHeight < 1.76
export const cropped = (options, screen) => !options.tall && !!screen && isTallish(screen)
export const fills = (options, screen) =>
  options.fill ??
  (options.tall ? options.kind === 'game' : isWide(screen) || cropped(options, screen))

// A filled picture follows what the game draws at its edges, until someone chooses the part or the
// size themselves.
export const adapts = (options, screen) =>
  !!screen?.videoWidth &&
  !options.tall &&
  options.screenSides == null &&
  fills(options, screen) &&
  !(options.screenZoom > 1) &&
  Math.abs((options.screenX ?? 0.5) - 0.5) < 0.1 &&
  Math.abs((options.screenY ?? 0.5) - 0.5) < 0.1
// How much of one direction has to show, so that everything between two places is in view.
const span = (from, to, at) => Math.max(1 - from / at, (to - at) / (1 - at))
// Whether a filled picture has opened so far by itself that viewers see the whole screen, with bars.
export function opened(options, screen) {
  const to = adapts(options, screen) && screen.need?.to
  if (!to) return false
  const { screenX = 0.5, screenY = 0.5 } = options
  return span(to.left, to.right, screenX) > 0.99 && span(to.top, to.bottom, screenY) > 0.99
}
function filledScale(screen, options, box) {
  const [across, down] = [box.w / screen.videoWidth, box.h / screen.videoHeight]
  const [least, most] = [Math.min(across, down), Math.max(across, down)]
  if (options.tall) return most
  if (options.screenSides != null)
    return most / (1 + ((most / least - 1) * options.screenSides) / 100)
  const need = adapts(options, screen) && needNow(screen.need)
  if (!need) return most
  const wide = span(need.left, need.right, options.screenX ?? 0.5)
  const high = span(need.top, need.bottom, options.screenY ?? 0.5)
  return Math.max(least, Math.min(most, across / Math.max(wide, 0.01), down / Math.max(high, 0.01)))
}

// Where the screen lands inside a box, and how much of it hangs over the edge to be dragged.
export function view(screen, options, box = screenBox(options)) {
  const { videoWidth, videoHeight } = screen
  const zoom = Math.min(3, Math.max(1, Number(options.screenZoom) || 1))
  const s =
    zoom *
    (fills(options, screen)
      ? filledScale(screen, options, box)
      : Math.min(box.w / videoWidth, box.h / videoHeight))
  const w = videoWidth * s,
    h = videoHeight * s
  const place = (room, size, at = 0.5) => (room - size) * (size > room ? at : 0.5)
  const rect = {
    x: box.x + place(box.w, w, options.screenX),
    y: box.y + place(box.h, h, options.screenY),
    w,
    h,
  }
  return options.closeup ? closeUp(options.closeup, rect, screen, box) : rect
}

// The picture's own colors in place of black bars, so soft and slow that they never distract from
// the game. Two tiny copies are refreshed ten times a second and stretched, at almost no cost.
let haze,
  soft,
  hazed = 0
function paintHaze(ctx, screen, { w, h }, still) {
  if (typeof OffscreenCanvas === 'undefined') return
  haze ??= new OffscreenCanvas(16, 9).getContext('2d')
  soft ??= new OffscreenCanvas(160, 90).getContext('2d')
  const now = performance.now()
  if (!still && now - hazed > 100) {
    haze.globalAlpha = now - hazed > 2000 ? 1 : 0.06
    haze.imageSmoothingQuality = 'high'
    haze.drawImage(screen, 0, 0, 16, 9)
    soft.filter = 'blur(14px)'
    // Larger than its canvas, so the blur has no dark rim.
    soft.drawImage(haze.canvas, -30, -17, 220, 124)
    hazed = now
  }
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(soft.canvas, 0, 0, w, h)
  ctx.fillStyle = '#0a0d14b0'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

export function cameraRect(camera, options, w, h) {
  // The broken lower part of an unfinished picture hangs over the edge and is cut off.
  const good = camera.videoHeight * (1 - (camera.cut || 0))
  const zoom = Math.min(3, Math.max(1, Number(options.zoom) || 1))
  // Moving sideways needs picture beyond the edge. A round frame has plenty, a full one grows a little.
  const aside = Math.abs((options.cameraX ?? 0.5) - 0.5) * 2
  const scale = Math.max(
    (w / camera.videoWidth) * Math.max(zoom, 1 + 0.5 * aside),
    (h / good) * zoom,
  )
  const dw = camera.videoWidth * scale,
    dh = good * scale
  const shift = (room, at = 0.5) => Math.max(0, room) * (at - 0.5)
  return {
    ...{ dw, dh, full: camera.videoHeight * scale },
    dx: shift(dw - w, options.cameraX),
    dy: shift(dh - h, options.cameraY),
  }
}

function paintCamera(ctx, camera, options, { x, y, w, h }, radius) {
  const { dw, dh, full, dx, dy } = cameraRect(camera, options, w, h)
  // Someone cut out of their room stands freely, without a frame.
  if (camera.clear) radius = 0
  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  if (radius && options.frameShadow) {
    ctx.save()
    ctx.shadowColor = '#000000b0'
    ctx.shadowBlur = 34 * (ctx.getTransform?.().a ?? 1)
    ctx.shadowOffsetY = 10 * (ctx.getTransform?.().a ?? 1)
    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, radius)
    ctx.fill()
    ctx.restore()
  }
  ctx.beginPath()
  if (radius) ctx.roundRect(-w / 2, -h / 2, w, h, radius)
  else ctx.rect(-w / 2, -h / 2, w, h)
  ctx.clip()
  ctx.save()
  // What hangs over the edge can be moved, for people who do not sit in the middle.
  ctx.translate(dx, dy)
  if (options.mirror) ctx.scale(-1, 1)
  ctx.drawImage(camera, -dw / 2, -dh / 2, dw, full)
  // Laying the picture over itself lifts the dark parts and leaves the bright ones alone.
  ctx.globalCompositeOperation = 'screen'
  for (let light = lightOf(camera, options) / 50; light > 0.01; light--) {
    ctx.globalAlpha = Math.min(1, light)
    ctx.drawImage(camera, -dw / 2, -dh / 2, dw, full)
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.restore()
  // The border stays with the frame, wherever the picture inside it was moved.
  const line = radius ? frameLine(options) : null
  if (line) {
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, radius)
    ctx.lineWidth = line.width
    ctx.strokeStyle = line.color
    ctx.stroke()
  }
  ctx.restore()
}

function paintLabel(ctx, options, right, y = 612) {
  ctx.save()
  ctx.font = '600 28px "Segoe UI", Arial'
  const label = options.brand || 'Live session'
  const width = Math.min(520, ctx.measureText(label).width + 58)
  let x = right ? 1240 - width : 40
  const own = placed(options, 'label', width, 68)
  if (own) {
    ctx.translate(own.x, own.y)
    ctx.scale(own.s, own.s)
    x = y = 0
    noteBox('label', own.x, own.y, own.w, own.h, own.s)
  } else noteBox('label', x, y, width, 68)
  ctx.fillStyle = '#0a111bee'
  ctx.beginPath()
  ctx.roundRect(x, y, width, 68, 12)
  ctx.fill()
  ctx.fillStyle = palettes[options.theme || 'Tide'][3]
  ctx.fillRect(x + 14, y + 18, 5, 32)
  ctx.fillStyle = 'white'
  ctx.fillText(label, x + 32, y + 43, width - 46)
  ctx.restore()
}

// The frame hugs a picture that is smaller than its space, such as a very wide screen.
function paintScreen(ctx, screen, options, box, radius) {
  const { x, y, w, h } = view(screen, options, box)
  const size = [Math.min(w, box.w), Math.min(h, box.h)]
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(Math.max(x, box.x), Math.max(y, box.y), ...size, radius)
  ctx.clip()
  ctx.drawImage(screen, x, y, w, h)
  if (radius) {
    ctx.lineWidth = 4
    ctx.strokeStyle = '#ffffff40'
    ctx.stroke()
  }
  ctx.restore()
}

function paintDuo(ctx, screen, camera, options) {
  paintBackdrop(ctx, options.theme || 'Tide', options)
  ctx.fillStyle = '#05081073'
  ctx.fillRect(0, 0, 1280, 720)
  paintScreen(ctx, screen, options, DUO, 18)
  const tall = options.chatOnStream ? CAMERA_WITH_CHAT : COLUMN.h
  paintCamera(ctx, camera, options, { ...COLUMN, h: tall }, 18)
  if (options.lower) paintLabel(ctx, options, false)
}

// Whole when it stands freely, and filling its frame when it was given a shape to fill.
function paintPicture(ctx, picture, { x, y, w, h }, shape, zoom = 1) {
  const fit = shape === 'Rounded' ? Math.min : Math.max
  const s = fit(w / picture.width, h / picture.height) * zoom
  const [pw, ph] = [picture.width * s, picture.height * s]
  ctx.save()
  if (shape !== 'Rounded') {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, shape === 'Circle' ? w / 2 : 0)
    ctx.clip()
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, x + (w - pw) / 2, y + (h - ph) / 2, pw, ph)
  ctx.restore()
}

// Where the camera is in the picture, for clips that lift it out. Null when it fills everything.
export function cameraBox(options, scene, active) {
  if (!active.camera || options.tall) return null
  const layout = findLayout(options, scene)
  if (layout) {
    const piece = layout.pieces.find(({ kind }) => kind === 'camera')
    if (!piece || piece.w > 70) return null
    const { x, y, w, h, shape } = piece
    return { x: x * 12.8, y: y * 7.2, w: w * 12.8, h: h * 7.2, shape }
  }
  if (!active.screen) return null
  if (scene === 'duo')
    return { ...COLUMN, h: options.chatOnStream ? CAMERA_WITH_CHAT : COLUMN.h, shape: 'Square' }
  if (scene !== 'mix') return null
  const { left: x, top: y, w, h } = bounds(options)
  return { x, y, w, h, shape: options.shape }
}

// Stands in for real messages while a scene is being designed.
function paintSampleChat(ctx, { x, y, w, h }) {
  const scale = w / 380
  const colors = ['#8eeaff', '#c891ff', '#ff9e56', '#4fd6ae']
  ctx.save()
  for (let i = 0, bottom = y + h; bottom - 58 * scale >= y; i++, bottom -= 66 * scale) {
    ctx.fillStyle = '#0a0e18d9'
    ctx.beginPath()
    ctx.roundRect(x, bottom - 58 * scale, w, 58 * scale, 12 * scale)
    ctx.fill()
    ctx.fillStyle = colors[i % 4]
    ctx.fillRect(x + 14 * scale, bottom - 44 * scale, w * 0.24, 9 * scale)
    ctx.fillStyle = '#ffffffc0'
    ctx.fillRect(x + 14 * scale, bottom - 24 * scale, w * (0.75 - (i % 3) * 0.16), 9 * scale)
  }
  ctx.restore()
}

// Whether a scene keeps changing by itself, so it has to be drawn again and again.
export function sceneMoves(options) {
  const card = isCard(options.scene) && cards[options.scene]
  if (card) {
    const own = options[card.picture]
    return own ? pictureMoves(own) : !!options.cardMotion
  }
  return !!findLayout(options, options.scene)?.pieces.some(
    ({ motion, picture }) => motion || (picture && pictureMoves(picture)),
  )
}

function paintLayout(ctx, media, options, layout, designing) {
  const frame = frameOf(options)
  const [px, py] = [frame.w / 100, frame.h / 100]
  if (layout.background === 'Blur' && media.screen?.videoWidth)
    paintHaze(ctx, media.screen, frame, options.still)
  else if (layout.background.startsWith('#')) {
    ctx.fillStyle = layout.background
    ctx.fillRect(0, 0, frame.w, frame.h)
  } else {
    const theme = palettes[layout.background] ? layout.background : 'Tide'
    paintBackdrop(ctx, theme, options)
  }
  const now = performance.now()
  for (const piece of layout.pieces) {
    if (piece.motion) {
      const move = motionAt(piece.motion, now, options.still || designing)
      const [cx, cy] = [(piece.x + piece.w / 2) * px, (piece.y + piece.h / 2) * py]
      ctx.save()
      ctx.translate(cx + move.x, cy + move.y)
      ctx.scale(move.s, move.s)
      ctx.translate(-cx, -cy)
      paintPiece(piece, move.inside)
      ctx.restore()
    } else paintPiece(piece)
  }
  function paintPiece(piece, zoom) {
    const box = { x: piece.x * px, y: piece.y * py, w: piece.w * px, h: piece.h * py }
    const radius = piece.shape === 'Circle' ? box.w / 2 : piece.shape === 'Square' ? 0 : 18
    const source = media[piece.kind]
    if (piece.kind === 'screen' && source?.videoWidth)
      paintScreen(ctx, source, options, box, radius)
    else if (piece.kind === 'camera' && source?.videoWidth)
      paintCamera(ctx, source, options, box, radius)
    else if (piece.kind === 'chat' && designing) paintSampleChat(ctx, box)
    else if (piece.kind === 'picture') {
      const picture = pictureFor(piece.picture, options.still || options.resting)
      if (picture) paintPicture(ctx, picture, box, piece.shape, zoom)
    } else if (piece.kind === 'box') {
      ctx.fillStyle = piece.color
      ctx.beginPath()
      ctx.roundRect(box.x, box.y, box.w, box.h, radius)
      ctx.fill()
    } else if (piece.kind === 'text') {
      const font = (size) => `700 ${size}px "Segoe UI", Arial`
      const measure = (line, size) => {
        ctx.font = font(size)
        return ctx.measureText(line).width
      }
      const { size, lines } = fitWords(measure, piece.text, box.w, box.h)
      ctx.save()
      ctx.font = font(size)
      ctx.textBaseline = 'middle'
      ctx.fillStyle = piece.color
      const top = box.y + (box.h - (lines.length - 1) * size * 1.1) / 2
      lines.forEach((line, i) => ctx.fillText(line, box.x, top + i * size * 1.1, box.w))
      ctx.restore()
    }
  }
}

function paintScene(ctx, media, options, designing) {
  if (
    ctx.canvas?.dataset?.compositor &&
    (options.scene !== 'mix' || options.tall || !options.d3d || !media.camera || !media.screen)
  )
    delete ctx.canvas.dataset.compositor
  const { scene, tall } = options
  const { w: width, h: height } = frameOf(options)
  const ready = (source) => (source?.videoWidth ? source : null)
  ctx.fillStyle = '#101216'
  ctx.fillRect(0, 0, width, height)
  if (isCard(scene)) {
    if (typeof document !== 'undefined') paintSlate(ctx, options)
    return
  }
  const layout = findLayout(options, scene)
  if (layout) return paintLayout(ctx, media, options, layout, designing)
  const screen = scene === 'camera' ? null : ready(media.screen)
  const camera = scene === 'screen' ? null : ready(media.camera)
  if (tall && screen) {
    paintHaze(ctx, screen, { w: width, h: height }, options.still)
    const boxes = tallBoxes(options, screen)
    paintScreen(ctx, screen, options, screenBox(options, !!camera, screen), 0)
    const round = options.shape === 'Circle' ? boxes.camera.w / 2 : 20
    if (camera) paintCamera(ctx, camera, options, boxes.camera, boxes.floats ? round : 0)
    if (options.lower)
      paintLabel(ctx, options, false, camera && boxes.split ? splitOf(options) - 88 : 912)
    return
  }
  if (scene === 'duo' && screen && camera) return paintDuo(ctx, screen, camera, options)
  if (
    screen &&
    camera &&
    options.d3d &&
    !options.lower &&
    !designing &&
    !camera.clear &&
    !options.frameShadow
  ) {
    const line = frameLine(options)
    const rect = view(screen, options)
    const { left, top, w, h } = bounds(options)
    const { dw, dh, full, dx, dy } = cameraRect(camera, options, w, h)
    const width = options.mirror ? -dw : dw
    const crop = [left + (w - width) / 2 + dx, top + (h - dh) / 2 + dy, width, full]
    if (
      rect.w >= 1279.99 &&
      rect.h >= 719.99 &&
      composite(
        ctx,
        screen,
        camera,
        rect,
        crop,
        [left, top, w, h],
        options.shape === 'Circle' ? w / 2 : 20,
        lightOf(camera, options) / 50,
        line?.color ?? '#000000',
        line?.width ?? 0,
      )
    ) {
      if (ctx.canvas.dataset && ctx.canvas.dataset.compositor !== 'd3d11')
        ctx.canvas.dataset.compositor = 'd3d11'
      return
    }
  }
  if (ctx.canvas?.dataset?.compositor) delete ctx.canvas.dataset.compositor
  if (screen) {
    const { x, y, w, h } = view(screen, options)
    if (w < 1279 || h < 719) paintHaze(ctx, screen, { w: width, h: height }, options.still)
    ctx.drawImage(screen, x, y, w, h)
  } else if (!camera) {
    const glow = ctx.createRadialGradient(640, 680, 20, 640, 520, 760)
    glow.addColorStop(0, '#22355f')
    glow.addColorStop(1, '#11161e')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, width, height)
  }
  if (camera?.clear && !screen) paintBackdrop(ctx, options.theme || 'Tide', options)
  if (camera && !screen) paintCamera(ctx, camera, options, { x: 0, y: 0, w: width, h: height }, 0)
  if (options.lower) paintLabel(ctx, options, camera && screen && options.x < 0.5, tall ? 912 : 612)
  if (camera && screen) {
    const { left: x, top: y, w, h } = bounds(options)
    paintCamera(ctx, camera, options, { x, y, w, h }, options.shape === 'Circle' ? w / 2 : 20)
  }
}
