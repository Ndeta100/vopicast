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

// Large words over the app's artwork, or over a picture of the stream.
export async function design({ text, colors = 'Tide', picture, logo }) {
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
  const { size, lines } = fitText(measure, text, 1010, [190, 165, 140, 120, 100, 84, 70])
  ctx.font = font(size)
  ctx.textBaseline = 'middle'
  ctx.shadowColor = '#0009'
  ctx.shadowBlur = 26
  const step = size * 1.02
  const top = HEIGHT / 2 - ((lines.length - 1) * step) / 2
  lines.forEach((line, i) => {
    ctx.fillStyle = lines.length > 1 && i === lines.length - 1 ? accent : '#ffffff'
    ctx.fillText(line, 72, top + i * step, 1130)
  })
  ctx.shadowBlur = 0
  ctx.fillStyle = accent
  ctx.fillRect(0, HEIGHT - 14, WIDTH, 14)
  if (logo) {
    const scale = 130 / Math.max(logo.width, logo.height)
    const [w, h] = [logo.width * scale, logo.height * scale]
    ctx.drawImage(logo, WIDTH - w - 44, 44, w, h)
  }
  return save(ctx)
}
