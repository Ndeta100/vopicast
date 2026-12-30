import { frameOf, heightOf } from './frame.mjs'
import { cameraLight } from './light.mjs'
import { hidesRoom, strengths } from './looks.mjs'
import { isCard, paint } from './scene.mjs'

// What the broadcaster needs to go on without this window. The scene is painted three times: with
// black where the live screen and camera belong, and with each of them white once. The differences
// say exactly how much of each shows at every point, so every layout, shape and label comes out right.
const stand = (source, colour) => {
  if (!source?.videoWidth) return null
  const image = new OffscreenCanvas(4, 4)
  const ctx = image.getContext('2d')
  ctx.fillStyle = colour
  ctx.fillRect(0, 0, 4, 4)
  return Object.assign(image, {
    videoWidth: source.videoWidth,
    videoHeight: source.videoHeight,
    cut: source.cut,
    whole: source.whole,
    need: source.need && { ...source.need, at: -Infinity },
  })
}
const rest = () => new Promise((resolve) => setTimeout(resolve, 30))

function shoot(size, media, options, logo, whites) {
  const { width, height } = size
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  const frame = frameOf(options)
  const scale = width / frame.w
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  const fakes = {}
  for (const id of ['screen', 'camera']) {
    const fake = stand(media[id], whites === id ? '#fff' : '#000')
    if (fake) fakes[id] = fake
  }
  const place = {}
  const draw = ctx.drawImage.bind(ctx)
  ctx.drawImage = (image, x, y, w, h, ...more) => {
    const id = Object.keys(fakes).find((name) => fakes[name] === image)
    // Laying the camera over itself for more light would be counted twice.
    if (id && !place[id]) {
      const m = ctx.getTransform()
      place[id] = {
        x: (m.a * x + m.e) / width,
        y: (m.d * y + m.f) / height,
        w: (m.a * w) / width,
        h: (m.d * h) / height,
      }
    }
    draw(image, x, y, w, h, ...more)
  }
  // Chat and alerts would stand still, so they are left out.
  const overlay = { logo, messages: [], alert: null, moving: false }
  paint(ctx, fakes, { ...options, d3d: false, light: 0, autoLight: false, still: true }, overlay)
  return { pixels: ctx.getImageData(0, 0, width, height).data, place }
}
// How much of the source shows, from the pictures with and without it.
export function opening(black, white, to, step, at) {
  for (let i = 0, n = at; i < black.length; i += 4, n += step)
    to[n] =
      (white[i] - black[i] + (white[i + 1] - black[i + 1]) + (white[i + 2] - black[i + 2])) / 3
}

// A room that someone hides must never appear. The broadcaster cannot hide it, so it leaves the
// camera out until this window is back.
const shareable = (media, options) => (hidesRoom(options) ? { ...media, camera: null } : media)

// Pauses between the steps, so the stream that is running now keeps its rhythm.
export async function pictureScene({ width, media: all, options, logo }) {
  const media = shareable(all, options)
  const size = { width, height: heightOf(width) }
  const plain = shoot(size, media, options, logo)
  await rest()
  const base = new Uint8ClampedArray(plain.pixels)
  for (let i = 3; i < base.length; i += 4) base[i] = 0
  const hole = new Uint8Array(size.width * size.height)
  if (plain.place.screen) {
    await rest()
    const { pixels } = shoot(size, media, options, logo, 'screen')
    await rest()
    opening(plain.pixels, pixels, base, 4, 3)
  }
  if (plain.place.camera) {
    await rest()
    const { pixels } = shoot(size, media, options, logo, 'camera')
    await rest()
    opening(plain.pixels, pixels, hole, 1, 0)
  }
  return { base: base.buffer, hole: hole.buffer, place: plain.place }
}

// Windows' own name for a device, from the way Chromium writes it.
export const windowsName = (label = '') =>
  label
    .replace(/^(Default|Communications) - /, '')
    .replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')
    .trim()

export function factsOf({ media, options, active, volume, place, micName }) {
  const card = isCard(options.scene)
  const camera = media.camera?.srcObject?.getVideoTracks()[0]
  const { contrast, colour, warmth, tint } = strengths(options)
  return {
    place,
    screen: !!active.screen && !card,
    camera: active.camera && !card && !hidesRoom(options) ? windowsName(camera?.label) : '',
    look: { contrast, colour, warmth, tint },
    light: media.camera ? cameraLight(media.camera, options) / 50 : 0,
    mic: active.mic ? { gain: volume('mic') / 100, name: micName } : null,
    sound: active.sound ? { gain: volume('screen') / 100, all: active.sound === 'all' } : null,
    duck: options.duck,
  }
}
