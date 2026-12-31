import { backdropGently, palettes } from './slates.mjs'

// The size YouTube asks for.
const WIDTH = 1280
const HEIGHT = 720
const FONT = '"Segoe UI Variable Display", "Segoe UI", Arial'

function sheet() {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
  return canvas.getContext('2d', { willReadFrequently: true })
}
const save = (ctx) => ctx.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })

// Fills the whole sheet and keeps the middle of the picture.
function cover(ctx, picture, width, height) {
  const scale = Math.max(WIDTH / width, HEIGHT / height)
  const [w, h] = [width * scale, height * scale]
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h)
}

export async function fromFile(file) {
  const picture = await createImageBitmap(file)
  try {
    const ctx = sheet()
    cover(ctx, picture, picture.width, picture.height)
    return await save(ctx)
  } finally {
    picture.close()
  }
}

// Breaks text into the fewest lines that fit, as large as possible.
export function fitText(measure, text, width, sizes, most = 3) {
  const words = text.trim().split(/\s+/)
  for (const size of sizes) {
    const lines = []
    let line = ''
    for (const word of words) {
      const longer = line ? line + ' ' + word : word
      if (line && measure(longer, size) > width) {
        lines.push(line)
        line = word
      } else line = longer
    }
    lines.push(line)
    if (lines.length <= most && lines.every((item) => measure(item, size) <= width))
      return { size, lines }
  }
  return { size: sizes.at(-1), lines: [words.join(' ')] }
}

// A picture beside the words stands in a tilted frame with a border and a soft shadow.
const SIDE = { x: 742, y: 118, w: 470, h: 484, turn: 0.045 }
function frame(ctx, picture, accent) {
  const { x, y, w, h, turn } = SIDE
  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.rotate(turn)
  const shape = new Path2D()
  shape.roundRect(-w / 2, -h / 2, w, h, 34)
  ctx.save()
  ctx.shadowColor = '#000c'
  ctx.shadowBlur = 60
  ctx.shadowOffsetY = 22
  ctx.fillStyle = '#000'
  ctx.fill(shape)
  ctx.restore()
  ctx.save()
  ctx.clip(shape)
  const scale = Math.max(w / picture.width, h / picture.height)
  const [pw, ph] = [picture.width * scale, picture.height * scale]
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(picture, -pw / 2, -ph / 2, pw, ph)
  ctx.restore()
  ctx.lineWidth = 9
  ctx.strokeStyle = accent
  ctx.stroke(shape)
  ctx.restore()
}

// Large words over the app's artwork, over a picture, or beside one.
export async function design({ text, colors = 'Tide', picture: given, beside, logo }) {
  const side = beside && given
  const picture = side ? null : given
  const artwork = picture ? null : await backdropGently(colors)
  const ctx = sheet()
  const [dark, , , accent] = palettes[colors]
  if (picture) {
    cover(ctx, picture, picture.width, picture.height)
    const shade = ctx.createLinearGradient(0, 0, WIDTH, 0)
    shade.addColorStop(0, dark + 'f0')
    shade.addColorStop(0.55, dark + 'a0')
    shade.addColorStop(1, dark + '10')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
  } else ctx.drawImage(artwork, 0, 0, WIDTH, HEIGHT)
  const font = (size) => `800 ${size}px ${FONT}`
  const measure = (line, size) => {
    ctx.font = font(size)
    return ctx.measureText(line).width
  }
  if (side) frame(ctx, side, accent)
  const room = side ? 620 : 1010
  const { size, lines } = fitText(
    measure,
    text,
    room,
    [190, 165, 140, 120, 100, 84, 70],
    side ? 4 : 3,
  )
  ctx.font = font(size)
  ctx.textBaseline = 'middle'
  ctx.shadowColor = '#0009'
  ctx.shadowBlur = 26
  const step = size * 1.02
  const top = HEIGHT / 2 - ((lines.length - 1) * step) / 2
  lines.forEach((line, i) => {
    ctx.fillStyle = lines.length > 1 && i === lines.length - 1 ? accent : '#ffffff'
    ctx.fillText(line, 72, top + i * step, side ? room : 1130)
  })
  ctx.shadowBlur = 0
  ctx.fillStyle = accent
  ctx.fillRect(0, HEIGHT - 14, WIDTH, 14)
  if (logo) {
    const scale = 130 / Math.max(logo.width, logo.height)
    const [w, h] = [logo.width * scale, logo.height * scale]
    ctx.drawImage(logo, side ? 72 : WIDTH - w - 44, 44, w, h)
  }
  return save(ctx)
}
