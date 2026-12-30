// What people can change about their camera picture, without anything that draws. Shared by the
// window, the assistant and the takeover program.
const between = (n, low, high) =>
  Number.isFinite(Number(n)) ? Math.min(high, Math.max(low, Number(n))) : 0

export const tones = {
  camContrast: { name: 'Contrast', min: -50, max: 50 },
  camColor: { name: 'Color', min: -100, max: 100 },
  camWarmth: { name: 'Warmth', min: -50, max: 50 },
  camTint: { name: 'Green or pink', min: -50, max: 50 },
  camSharp: { name: 'Sharpness', min: 0, max: 100 },
  camSmooth: { name: 'Smooth skin', min: 0, max: 100 },
}
const look = (values) => ({
  ...Object.fromEntries(Object.keys(tones).map((key) => [key, 0])),
  ...values,
})
export const looks = {
  Natural: look({}),
  Clear: look({ camContrast: 10, camColor: 10, camSharp: 35 }),
  Soft: look({ camContrast: -6, camColor: 6, camWarmth: 8, camSmooth: 55 }),
  Warm: look({ camContrast: 5, camColor: 10, camWarmth: 28 }),
  Cool: look({ camContrast: 8, camWarmth: -24, camTint: 4 }),
  Vivid: look({ camContrast: 16, camColor: 42, camSharp: 20 }),
  Cinema: look({ camContrast: 22, camColor: -20, camWarmth: 12, camSharp: 10 }),
  'Black & white': look({ camContrast: 15, camColor: -100 }),
}
export const lookOf = (options) =>
  Object.keys(looks).find((name) =>
    Object.entries(looks[name]).every(([key, value]) => (options[key] ?? 0) === value),
  ) ?? 'Own'

export const backgrounds = {
  none: { name: 'As it is' },
  blur: { name: 'Blur' },
  remove: { name: 'Remove' },
  green: { name: 'Green screen' },
}
export const lookDefaults = {
  ...looks.Natural,
  camBackground: 'none',
  camBlur: 50,
  camKey: '#00c040',
  camKeyRange: 45,
  frameColor: 'theme',
  frameWidth: 7,
  frameShadow: false,
}
const COLOR = /^#[0-9a-f]{6}$/i
export function tidyLook(saved) {
  const made = {}
  for (const [key, { min, max }] of Object.entries(tones)) made[key] = between(saved[key], min, max)
  const usual = (key, low, high) =>
    Number.isFinite(saved[key]) ? between(saved[key], low, high) : lookDefaults[key]
  return {
    ...made,
    camBackground: Object.hasOwn(backgrounds, saved.camBackground) ? saved.camBackground : 'none',
    camBlur: usual('camBlur', 0, 100),
    camKey:
      COLOR.test(saved.camKey) && strongColor(saved.camKey) ? saved.camKey : lookDefaults.camKey,
    camKeyRange: usual('camKeyRange', 0, 100),
    frameColor:
      ['theme', 'none'].includes(saved.frameColor) || COLOR.test(saved.frameColor)
        ? saved.frameColor
        : 'theme',
    frameWidth: usual('frameWidth', 0, 24),
    frameShadow: saved.frameShadow === true,
  }
}

export const hidesRoom = (options) => (options.camBackground ?? 'none') !== 'none'
// Without a background the person is cut out, so there is no frame to draw around them.
export const cutsOut = (options) => ['remove', 'green'].includes(options.camBackground)
export const isPlain = (options) =>
  !hidesRoom(options) && Object.keys(tones).every((key) => !options[key])

// Grey, black and white are also in faces, hair and clothes. Only a strong color can be a cloth.
export function strongColor(hex) {
  const parts = (hex.match(/[0-9a-f]{2}/gi) ?? []).map((part) => parseInt(part, 16))
  return Math.max(...parts) - Math.min(...parts) >= 40
}
const plane = ([r, g, b]) => [
  (-0.1146 * r - 0.3854 * g + 0.5 * b) / 255,
  (0.5 * r - 0.4542 * g - 0.0458 * b) / 255,
]
// How much of the camera picture has the color of the cloth, from 0 to 1.
export function clothShare(pixels, { camKey, camKeyRange }) {
  const key = plane(camKey.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16)))
  let count = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const at = plane([pixels[i], pixels[i + 1], pixels[i + 2]])
    if (Math.hypot(at[0] - key[0], at[1] - key[1]) < keyRange(camKeyRange)) count++
  }
  return count / (pixels.length / 4)
}
export const keyRange = (camKeyRange) => 0.05 + (camKeyRange ?? 45) * 0.004
let glance
export function clothIn(camera, options) {
  if (!camera?.videoWidth) return 1
  glance ??= new OffscreenCanvas(64, 36).getContext('2d', { willReadFrequently: true })
  glance.drawImage(camera, 0, 0, 64, 36)
  return clothShare(glance.getImageData(0, 0, 64, 36).data, options)
}

// The color of the cloth, from the two top corners of the camera picture.
export function clothColor(camera) {
  if (!camera?.videoWidth) return null
  const ctx = new OffscreenCanvas(2, 1).getContext('2d', { willReadFrequently: true })
  const { videoWidth: w, videoHeight: h } = camera
  ctx.imageSmoothingQuality = 'high'
  for (const x of [0, 1])
    ctx.drawImage(camera, x ? w * 0.85 : w * 0.03, h * 0.05, w * 0.12, h * 0.2, x, 0, 1, 1)
  const [a, b] = [0, 4].map((at) => [...ctx.getImageData(0, 0, 2, 1).data.slice(at, at + 3)])
  // One corner can hold a lamp or a shelf. The more colorful one is the cloth.
  const strong = (c) => Math.max(...c) - Math.min(...c)
  const best = strong(a) > strong(b) ? a : b
  const found = '#' + best.map((n) => n.toString(16).padStart(2, '0')).join('')
  return strongColor(found) ? found : null
}

// The numbers the drawing code works with. picture.h uses the first four in the same way.
export const strengths = (options) => ({
  contrast: 1 + (options.camContrast ?? 0) * 0.012,
  colour: 1 + (options.camColor ?? 0) * ((options.camColor ?? 0) > 0 ? 0.006 : 0.01),
  warmth: (options.camWarmth ?? 0) / 50,
  tint: (options.camTint ?? 0) / 50,
  sharp: (options.camSharp ?? 0) / 100,
  smoothing: (options.camSmooth ?? 0) / 100,
})
