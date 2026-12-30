// Some cameras send more than their USB connection can carry. The pictures then arrive unfinished,
// and Windows fills the missing bottom by repeating the last row, which looks like vertical stripes.
const WIDTH = 48
const LEAST = 0.03

const differ = (a, i, b, j, width) => {
  let sum = 0
  for (let x = 0; x < width * 4; x++) if (x % 4 < 3) sum += Math.abs(a[i + x] - b[j + x])
  return sum / (width * 3)
}
// How much of the bottom is one row repeated, from 0 to 1. Real rows always differ a little.
export function stripes(pixels, width, height) {
  const row = width * 4
  const last = (height - 1) * row
  let least = 255,
    most = 0
  for (let x = 0; x < width; x++) {
    least = Math.min(least, pixels[last + x * 4 + 1])
    most = Math.max(most, pixels[last + x * 4 + 1])
  }
  // One flat color could be a real black bar.
  if (most - least < 12) return 0
  let y = height - 1
  while (y > 0 && differ(pixels, last, pixels, (y - 1) * row, width) < 1.2) y--
  // A drawn picture, such as that of a virtual camera, has equal rows elsewhere too. A lens never does.
  let equal = 0
  for (let i = 1; i < y; i++) if (!differ(pixels, i * row, pixels, (i - 1) * row, width)) equal++
  if (equal > y * 0.1) return 0
  const share = (height - y) / height
  return share > LEAST && share < 0.95 ? share : 0
}

// What to ask the camera for instead, or null when there is nothing smaller left.
export function calmer({ height, fps }) {
  if (fps > 31) return { cameraHeight: height, cameraFps: 30 }
  if (height > 720) return { cameraHeight: 720, cameraFps: 30 }
  if (height > 480) return { cameraHeight: 480, cameraFps: 30 }
  return null
}

// Remembers the last looks. The stripes are cut off at once; the camera is asked for less only when
// it happens again and again. A still image with stripes in it is not a broken camera.
export function createJudge() {
  let looks = []
  return (share, row) => {
    const before = looks.at(-1)?.row
    const moves = !before || differ(before, 0, row, 0, row.length / 4) > 0.2
    looks = [...looks, { share: moves ? share : 0, row }].slice(-6)
    const torn = looks.filter((look) => look.share)
    return {
      cut: torn.length > 1 ? Math.min(0.6, Math.max(...torn.map((look) => look.share)) + 0.01) : 0,
      broken: torn.length >= 3,
    }
  }
}

export function watchForTears(video, onBroken) {
  const judge = createJudge()
  let timer,
    told = false,
    stopped = false,
    sheet
  async function look() {
    try {
      const height = video.videoHeight
      if (height && video.readyState >= 2) {
        const small = await createImageBitmap(video, {
          resizeWidth: WIDTH,
          resizeHeight: height,
          resizeQuality: 'pixelated',
        })
        if (sheet?.canvas.height !== height)
          sheet = new OffscreenCanvas(WIDTH, height).getContext('2d', { willReadFrequently: true })
        sheet.drawImage(small, 0, 0)
        small.close()
        const { data } = sheet.getImageData(0, 0, WIDTH, height)
        const { cut, broken } = judge(stripes(data, WIDTH, height), data.slice(-WIDTH * 4))
        if (stopped) return
        video.cut = cut
        if (broken && !told) {
          told = true
          onBroken()
        }
      }
    } catch {}
    if (!stopped) timer = setTimeout(look, performance.now() - began < 15000 ? 500 : 3000)
  }
  const began = performance.now()
  look()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
