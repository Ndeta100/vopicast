import { frameOf, wrap } from './frame.mjs'
import { wander } from './motion.mjs'
import { pictureFor } from './pictures.mjs'

// Render once at full HD. Reuse the same artwork for program output and scene previews.
export const palettes = {
  Tide: ['#061338', '#09266a', '#1474bd', '#8eeaff', '#ecaeea', '#5746c8'],
  Iris: ['#100c20', '#291856', '#6144bb', '#c891ff', '#ffe2fc', '#5264ff'],
  Ember: ['#1c0c14', '#47162b', '#b84239', '#ff9e56', '#fff3c9', '#f53576'],
}
const cache = new Map()
function* paint(theme) {
  // Painted by the processor, once. On the graphics card, these large soft shapes leave
  // about 275 MB of working memory behind for as long as the app is open.
  const c = new OffscreenCanvas(1920, 1080)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.scale(1.5, 1.5)
  const p = palettes[theme]
  // Layer translucent arcs, luminous edges and reflected light in a static texture.
  const fog = g.createRadialGradient(910, 335, 0, 910, 335, 585)
  fog.addColorStop(0, '#ffecdb')
  fog.addColorStop(0.24, p[4])
  fog.addColorStop(0.58, p[5])
  fog.addColorStop(1, p[0])
  g.fillStyle = fog
  g.fillRect(0, 0, 1280, 720)
  function wave(y, angle, light, base, glint) {
    g.save()
    g.translate(790, y)
    g.rotate(angle)
    const shape = new Path2D()
    shape.moveTo(-1450, 190)
    shape.bezierCurveTo(-840, -370, -260, 300, 160, -20)
    shape.bezierCurveTo(530, -350, 660, 30, 1150, -190)
    shape.lineTo(1400, 1500)
    shape.lineTo(-1450, 1500)
    shape.closePath()
    const field = g.createRadialGradient(325, -235, 0, 325, -235, 660)
    field.addColorStop(0, light)
    field.addColorStop(0.32, base)
    field.addColorStop(0.9, p[0])
    g.fillStyle = field
    g.fill(shape)
    g.clip(shape)
    g.shadowColor = glint
    g.shadowBlur = 72
    g.strokeStyle = glint
    g.lineWidth = 7
    g.globalAlpha = 0.6
    g.stroke(shape)
    g.shadowBlur = 0
    g.lineWidth = 2
    g.strokeStyle = '#fff'
    g.stroke(shape)
    g.restore()
  }
  yield g
  wave(330, -0.28, p[4], p[2], p[3])
  yield g
  wave(370, 0.55, p[4], p[5], p[3])
  yield g
  wave(500, -0.49, p[3], p[5], p[4])
  yield g
  wave(682, 0.1, p[4], p[2], p[3])
  yield g
  wave(770, -0.54, p[3], p[1], p[5])
  yield g
  const shade = g.createLinearGradient(0, 0, 1060, 0)
  shade.addColorStop(0, p[0] + '94')
  shade.addColorStop(0.45, p[0] + '90')
  shade.addColorStop(1, p[0] + '00')
  g.fillStyle = shade
  g.fillRect(0, 0, 1280, 720)
  return c.transferToImageBitmap()
}

export function backdrop(theme) {
  if (!cache.has(theme)) {
    const steps = paint(theme)
    let step
    do step = steps.next()
    while (!step.done)
    cache.set(theme, step.value)
  }
  return cache.get(theme)
}
// The same picture in small pieces, so a running stream keeps every frame.
export async function backdropGently(theme) {
  const steps = paint(theme)
  while (!cache.has(theme)) {
    const step = steps.next()
    if (step.done) cache.set(theme, step.value)
    else {
      // Drawing is saved up until someone looks at the result. One dot makes it happen now.
      step.value.getImageData(0, 0, 1, 1)
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  return cache.get(theme)
}

// Where each title card keeps its words and colors, and what it says when nothing is chosen.
export const cards = {
  intro: {
    title: 'title',
    theme: 'theme',
    picture: 'titlePicture',
    colors: 'Tide',
    words: 'Starting soon',
    line: 'Get comfortable. We’ll be live shortly.',
  },
  break: {
    title: 'pause',
    theme: 'pauseTheme',
    picture: 'pausePicture',
    colors: 'Iris',
    words: 'Be right back',
    line: 'Thanks for staying with us.',
  },
  end: {
    title: 'ending',
    theme: 'endTheme',
    picture: 'endPicture',
    colors: 'Ember',
    words: 'Thanks for watching',
    line: 'See you next time.',
  },
}
// The artwork is wide. A tall picture shows the brightest third of it, with a shade under the words.
export function paintBackdrop(ctx, theme, options, { s, x, y } = { s: 1, x: 0, y: 0 }) {
  const { w, h } = frameOf(options)
  const box = [x * w, y * h, w * s, h * s]
  if (!options.tall) return ctx.drawImage(backdrop(theme), ...box)
  ctx.drawImage(backdrop(theme), 980, 0, 607.5, 1080, ...box)
  ctx.fillStyle = palettes[theme][0] + '8c'
  ctx.fillRect(0, 0, w, h)
}
const places = {
  wide: { x: 78, brand: 126, first: 353, only: 408, second: 478, size: 126, line: 610, room: 940 },
  tall: { x: 48, brand: 290, first: 520, only: 580, second: 624, size: 104, line: 720, room: 630 },
}
// A picture or animation of the person's own fills the card, with a shade that keeps the words clear.
function paintOwn(ctx, picture, theme, options) {
  const { w, h } = frameOf(options)
  const s = Math.max(w / picture.width, h / picture.height)
  const [pw, ph] = [picture.width * s, picture.height * s]
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, (w - pw) / 2, (h - ph) / 2, pw, ph)
  const [dark] = palettes[theme]
  const shade = ctx.createLinearGradient(0, 0, options.tall ? 0 : w, options.tall ? h : 0)
  shade.addColorStop(0, dark + (options.tall ? '70' : 'e0'))
  shade.addColorStop(0.5, dark + 'a0')
  shade.addColorStop(1, dark + (options.tall ? '90' : '20'))
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, w, h)
}
export function paintSlate(ctx, options) {
  const card = cards[options.scene]
  const theme = options[card.theme] || card.colors
  const at = places[options.tall ? 'tall' : 'wide']
  const rests = options.still || options.resting
  const own = options[card.picture] && pictureFor(options[card.picture], rests)
  if (own) paintOwn(ctx, own, theme, options)
  else paintBackdrop(ctx, theme, options, wander(performance.now(), rests || !options.cardMotion))
  const accent = palettes[theme][3]
  ctx.save()
  ctx.textAlign = 'left'
  ctx.fillStyle = accent
  for (const [i, h] of [12, 25, 38, 19, 30, 12].entries()) {
    ctx.beginPath()
    ctx.roundRect(at.x + 8 + i * 8, at.brand - 8 - h / 2, 5, h, 3)
    ctx.fill()
  }
  ctx.letterSpacing = '4px'
  ctx.font = '600 20px "Segoe UI", Arial'
  ctx.fillStyle = '#edfffa'
  const brand = (options.brand || 'Live session').toUpperCase()
  ctx.fillText(brand, at.x + 75, at.brand, Math.min(740, at.room - 75))
  ctx.font = `bold ${at.size}px "Segoe UI", Arial`
  ctx.letterSpacing = '-4px'
  const title = options[card.title] || card.words
  const words = title.trim().split(/\s+/)
  const split = Math.ceil(words.length / 2)
  const first = words.length === 1 ? at.only : at.first
  ctx.fillText(words.slice(0, split).join(' '), at.x, first, at.room)
  ctx.fillStyle = accent
  ctx.fillText(words.slice(split).join(' '), at.x, at.second, at.room)
  ctx.letterSpacing = '0px'
  ctx.font = '400 28px "Segoe UI", Arial'
  ctx.fillStyle = '#e2f1f8'
  const text = (options.scene === 'intro' && options.tagline) || card.line
  const measure = (part) => ctx.measureText(part).width
  const lines = options.tall ? wrap(measure, text, at.room, 3) : [text]
  lines.forEach((part, i) => ctx.fillText(part, at.x + 9, at.line + i * 38, 1030))
  ctx.restore()
}
