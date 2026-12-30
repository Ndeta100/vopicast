// Some camera pictures end too early, and the last row is repeated down to the bottom, which looks
// like vertical stripes. With a slow USB connection the place changes from picture to picture. Some
// cameras do it by themselves, always at the same place, whatever size they are asked for.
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

// What to try next with a camera that sends unfinished pictures. Less data helps when the USB
// connection is too slow. If it does not help, the full size with its bottom cut off looks best.
export function nextTry({ height, fps, first }) {
  if (first) return height === first.cameraHeight ? null : { ...first, last: true }
  if (height <= 720 && fps <= 31) return null
  return { cameraHeight: 720, cameraFps: 30 }
}

// Remembers the last looks. The stripes are cut off at once; the camera is asked for less only when
// it happens again and again. A still image with stripes in it is not a broken camera.
export function createJudge() {
  let looks = []
  return (share, row) => {
    const before = looks.at(-1)?.row
    const moves = !before || differ(before, 0, row, 0, row.length / 4) > 0.2
    looks = [...looks, { share: moves ? share : 0, row }].slice(-8)
    const torn = looks.filter((look) => look.share)
    const shares = torn.map((look) => look.share)
    const steady = Math.max(...shares) - Math.min(...shares) < 0.03
    return {
      cut: torn.length > 1 ? Math.min(0.6, Math.max(...shares) + 0.01) : 0,
      // Always the same place: asking for a smaller picture would only make it worse. A slow USB
      // connection can hit the same place three times by chance, so that takes more looks.
      broken: torn.length >= (steady ? 6 : 3),
      steady,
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
        const { cut, broken, steady } = judge(stripes(data, WIDTH, height), data.slice(-WIDTH * 4))
        if (stopped) return
        video.cut = cut
        if (broken && !told) {
          told = true
          onBroken(steady)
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
