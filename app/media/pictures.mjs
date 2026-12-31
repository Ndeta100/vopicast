import { loadFile, removeFile, saveFile } from './library.mjs'
import { MOST_BYTES, openMoving } from './moving.mjs'

// Pictures people put in their own scenes. Each is drawn once at a sensible size and kept.
export const MOST_PICTURES = 20
const PIXELS = 1600
const ready = new Map()
// The ones that move, with what keeps them moving.
const moving = new Map()

// Large photos are reduced once, so drawing them stays free of cost.
export async function readPicture(file, pixels = PIXELS) {
  const picture = new Image()
  try {
    // decode() waits for the screen to refresh, which a minimized window hardly ever does.
    await new Promise((resolve, reject) => {
      picture.onload = resolve
      picture.onerror = reject
      picture.src = URL.createObjectURL(file)
    })
    // Some SVG files have no size of their own.
    const width = picture.naturalWidth || 512,
      height = picture.naturalHeight || 512
    const scale = Math.min(1, pixels / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(picture.src)
  }
}
export function pictureFor(id) {
  moving.get(id)?.wake()
  return ready.get(id)
}
export const pictureMoves = (id) => moving.has(id)
async function open(id, file) {
  const live = await openMoving(file, PIXELS)
  if (live) moving.set(id, live)
  ready.set(id, live ? live.picture : await readPicture(file))
}
export async function addPicture(id, file) {
  if (file.size > MOST_BYTES) throw Error('Too large')
  await open(id, file)
  await saveFile('picture-' + id, file)
}
// Resolves to true when something new can be drawn.
export async function loadPictures(ids) {
  const found = await Promise.all(
    ids
      .filter((id) => !ready.has(id))
      .map(async (id) => {
        const file = await loadFile('picture-' + id).catch(() => null)
        if (!file) return false
        return open(id, file).then(
          () => true,
          () => false,
        )
      }),
  )
  return found.some(Boolean)
}
export async function dropPicture(id) {
  moving.get(id)?.drop()
  moving.delete(id)
  ready.delete(id)
  await removeFile('picture-' + id).catch(() => {})
}
