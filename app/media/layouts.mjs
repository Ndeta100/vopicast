import { motions } from './motion.mjs'
import { palettes } from './slates.mjs'

// Scenes people make themselves. Positions and sizes are percent of the picture, so 50 is the middle.
export const MOST_SCENES = 12
export const MOST_PIECES = 12
export const pieces = {
  screen: { name: 'Screen', w: 60, h: 60, tall: [100, 40] },
  camera: { name: 'Camera', w: 25, h: 44, tall: [80, 25] },
  chat: { name: 'Chat', w: 26, h: 50, tall: [70, 25] },
  picture: { name: 'Picture', w: 30, h: 40, tall: [60, 20] },
  text: { name: 'Text', w: 50, h: 14, tall: [84, 9] },
  box: { name: 'Color box', w: 40, h: 16, tall: [84, 12] },
}
export const shapes = ['Rounded', 'Square', 'Circle']
export const backgrounds = [...Object.keys(palettes), 'Blur']
const COLOR = /^#[0-9a-f]{6}$/i

const between = (n, low, high, fallback) =>
  Number.isFinite(Number(n)) ? Math.min(high, Math.max(low, Number(n))) : fallback
const round = (n) => Math.round(n * 10) / 10

// The screen, camera and chat move by themselves, and stay where people look for them.
export const canMove = (kind) => ['picture', 'text', 'box'].includes(kind)

export function tidyPiece(piece, tall = false) {
  if (!piece || !Object.hasOwn(pieces, piece.kind)) return null
  const kind = pieces[piece.kind]
  const usual = tall ? { w: kind.tall[0], h: kind.tall[1] } : kind
  let w = between(piece.w, 4, 100, usual.w)
  let h = between(piece.h, 4, 100, usual.h)
  const shape = shapes.includes(piece.shape) ? piece.shape : 'Rounded'
  // The picture is not square, so a true circle has different sides in percent.
  if (shape === 'Circle' && piece.kind !== 'text') {
    if (!tall) w = Math.min(w, 56.25)
    h = tall ? (w * 9) / 16 : (w * 16) / 9
  }
  const text = piece.kind === 'text' ? String(piece.text ?? '').trim() : ''
  if (piece.kind === 'text' && !text) return null
  const picture = /^[a-z0-9]{4,20}$/.test(piece.picture) ? piece.picture : ''
  if (piece.kind === 'picture' && !picture) return null
  return {
    kind: piece.kind,
    x: round(between(piece.x, 0, 100 - w, 0)),
    y: round(between(piece.y, 0, 100 - h, 0)),
    w: round(w),
    h: round(h),
    shape,
    text: text.slice(0, 120),
    color: COLOR.test(piece.color) ? piece.color : '#ffffff',
    ...(piece.kind === 'picture' ? { picture } : {}),
    ...(canMove(piece.kind) && piece.motion !== 'None' && motions.includes(piece.motion)
      ? { motion: piece.motion }
      : {}),
  }
}
// Accepts a scene from storage, the editor or the assistant, and returns one that is safe to draw.
export function tidyScene(scene) {
  const name = String(scene?.name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
  if (!name || !/^my-[a-z0-9]+$/.test(scene.id)) return null
  const background = scene.background
  // A scene belongs to the picture it was made for. In the other one, everything would be stretched.
  const tall = scene.tall === true
  return {
    id: scene.id,
    name,
    tall,
    background: backgrounds.includes(background) || COLOR.test(background) ? background : 'Tide',
    pieces: (Array.isArray(scene.pieces) ? scene.pieces : [])
      .map((piece) => tidyPiece(piece, tall))
      .filter(Boolean)
      .slice(0, MOST_PIECES),
  }
}
export const tidyScenes = (list) =>
  (Array.isArray(list) ? list : []).map(tidyScene).filter(Boolean).slice(0, MOST_SCENES)

export const picturesIn = (scenes) => [
  ...new Set(scenes.flatMap(({ pieces }) => pieces.map(({ picture }) => picture)).filter(Boolean)),
]
export const newId = () => 'my-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
export const fitting = (options) =>
  (options.custom || []).filter(({ tall }) => !!tall === !!options.tall)
export const findLayout = (options, id) => options.custom?.find((scene) => scene.id === id)
export const sourcesOf = (layout) =>
  ['screen', 'camera'].filter((id) => layout.pieces.some(({ kind }) => kind === id))
export const sameName = (a, b) => a.trim().toLowerCase() === String(b).trim().toLowerCase()

// Later pieces lie on top. Says which ones hide something, as the assistant cannot see the picture.
export function overlaps(list) {
  const found = []
  list.forEach((below, i) => {
    for (const above of list.slice(i + 1)) {
      if (below.kind === 'box' || (above.kind === 'text' && below.kind !== 'text')) continue
      const w = Math.min(below.x + below.w, above.x + above.w) - Math.max(below.x, above.x)
      const h = Math.min(below.y + below.h, above.y + above.h) - Math.max(below.y, above.y)
      if (w <= 0 || h <= 0) continue
      const share = (w * h) / (below.w * below.h)
      if (share > (below.kind === 'screen' ? 0.4 : 0.15))
        found.push(`${above.kind} covers ${Math.round(share * 100)}% of ${below.kind}`)
    }
  })
  return found
}

const at = (kind, x, y, w, h, more) => ({ kind, x, y, w, h, ...more })
export const templates = [
  {
    name: 'Screen, you and chat',
    background: 'Tide',
    pieces: [
      at('screen', 2.5, 7, 70, 70),
      at('camera', 75, 7, 22.5, 40),
      at('chat', 75, 50, 22.5, 43),
      at('text', 2.5, 81, 70, 12, { text: 'My stream' }),
    ],
  },
  {
    name: 'Big you',
    background: 'Iris',
    pieces: [
      at('camera', 0, 0, 100, 100, { shape: 'Square' }),
      at('screen', 65, 5, 32, 32),
      at('box', 4, 79, 44, 14, { color: '#14102a' }),
      at('text', 6, 81, 40, 10, { text: 'Your name' }),
    ],
  },
  {
    name: 'Title',
    background: 'Ember',
    pieces: [
      at('text', 7, 30, 80, 24, { text: 'Big announcement' }),
      at('text', 7, 58, 60, 9, { text: 'Tell viewers more here', color: '#ff9e56' }),
    ],
  },
  { name: 'Empty', background: 'Tide', pieces: [] },
].map((item) => ({ ...item, pieces: item.pieces.map((piece) => tidyPiece(piece)) }))
export const tallTemplates = [
  {
    name: 'You, screen and words',
    background: 'Blur',
    pieces: [
      at('camera', 0, 0, 100, 32, { shape: 'Square' }),
      at('screen', 0, 32, 100, 40, { shape: 'Square' }),
      at('text', 6, 73, 88, 5, { text: 'My stream' }),
    ],
  },
  {
    name: 'Big you',
    background: 'Iris',
    pieces: [
      at('camera', 0, 0, 100, 100, { shape: 'Square' }),
      at('screen', 52, 12, 44, 14),
      at('box', 6, 65, 70, 9, { color: '#14102a' }),
      at('text', 10, 66, 62, 7, { text: 'Your name' }),
    ],
  },
  {
    name: 'Title',
    background: 'Ember',
    pieces: [
      at('text', 7, 30, 86, 20, { text: 'Big news today' }),
      at('text', 7, 53, 86, 8, { text: 'Tell viewers more here', color: '#ff9e56' }),
    ],
  },
  { name: 'Empty', background: 'Tide', pieces: [] },
].map((item) => ({ ...item, pieces: item.pieces.map((piece) => tidyPiece(piece, true)) }))

// Pulls a dragged edge or middle onto a nearby line, and reports the line so it can be shown.
export function snap(start, size, lines, reach = 1.2) {
  let best = null
  for (const line of lines)
    for (const part of [0, size / 2, size]) {
      const off = line - (start + part)
      if (Math.abs(off) <= reach && (!best || Math.abs(off) < Math.abs(best.off)))
        best = { off, line }
    }
  return best ? { value: start + best.off, line: best.line } : { value: start, line: null }
}

// The largest text that fits its box. Remembered, because scenes are drawn up to 60 times a second.
const fitted = new Map()
export function fitWords(measure, text, width, height) {
  const key = [text, Math.round(width), Math.round(height)].join('|')
  if (fitted.has(key)) return fitted.get(key)
  let result
  for (let size = height / 1.1; ; size *= 0.94) {
    const lines = []
    let line = ''
    for (const word of text.split(/\s+/)) {
      const longer = line ? line + ' ' + word : word
      if (line && measure(longer, size) > width) {
        lines.push(line)
        line = word
      } else line = longer
    }
    lines.push(line)
    result = { size, lines }
    const fits = lines.length * size * 1.1 <= height + 0.5
    if (size < 9 || (fits && lines.every((item) => measure(item, size) <= width))) break
  }
  if (fitted.size > 60) fitted.clear()
  fitted.set(key, result)
  return result
}
