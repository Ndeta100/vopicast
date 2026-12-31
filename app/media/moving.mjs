// Pictures that move: GIF, animated WebP and PNG, and short silent videos. Only one picture of each
// is in memory at a time, and each rests a moment after nobody has drawn it.
const REST = 1500
export const MOST_BYTES = 60e6
export const isVideo = (type = '') => /^video\/(mp4|webm)$/.test(type)
const sizeFor = (width, height, most) => {
  const s = Math.min(1, most / Math.max(width, height))
  return [Math.max(1, Math.round(width * s)), Math.max(1, Math.round(height * s))]
}
// How long one picture of an animation stays, in milliseconds. Files often say 0 and mean "normal".
export const holdFor = (microseconds) => {
  const ms = (microseconds || 0) / 1000
  return ms < 15 ? 100 : Math.min(ms, 10000)
}

async function openVideo(file) {
  const video = document.createElement('video')
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto' })
  const address = URL.createObjectURL(file)
  const drop = () => {
    video.pause()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(address)
  }
  try {
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve
      video.onerror = () => reject(Error('This video cannot be played'))
      video.src = address
    })
    if (!video.videoWidth) throw Error('This file has no picture')
  } catch (error) {
    drop()
    throw error
  }
  // Drawing code asks every picture for its width and height.
  video.width = video.videoWidth
  video.height = video.videoHeight
  let timer
  return {
    picture: video,
    wake() {
      if (video.paused) video.play().catch(() => {})
      clearTimeout(timer)
      timer = setTimeout(() => video.pause(), REST)
    },
    drop() {
      clearTimeout(timer)
      drop()
    },
  }
}

async function openAnimation(file, most) {
  if (typeof ImageDecoder === 'undefined' || !(await ImageDecoder.isTypeSupported(file.type)))
    return null
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type })
  try {
    await decoder.tracks.ready
    await decoder.completed
  } catch {
    decoder.close()
    return null
  }
  const count = decoder.tracks.selectedTrack?.frameCount ?? 1
  if (count < 2) {
    decoder.close()
    return null
  }
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  let next = 0,
    asked = 0,
    running = false,
    over = false
  async function show() {
    const { image } = await decoder.decode({ frameIndex: next })
    try {
      if (!canvas.dataset.ready) {
        const [width, height] = sizeFor(image.displayWidth, image.displayHeight, most)
        Object.assign(canvas, { width, height })
        canvas.dataset.ready = 'yes'
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      next = (next + 1) % count
      return holdFor(image.duration)
    } finally {
      image.close()
    }
  }
  try {
    await show()
  } catch (error) {
    decoder.close()
    throw error
  }
  async function run() {
    let due = performance.now()
    try {
      while (!over && performance.now() - asked < REST) {
        // Decoding takes time too, so the next picture is due after this one was, not after now.
        due = Math.max(due + (await show()), performance.now())
        await new Promise((resolve) => setTimeout(resolve, due - performance.now()))
      }
    } catch {
      // A damaged file keeps showing its last good picture.
      over = true
    }
    running = false
  }
  return {
    picture: canvas,
    wake() {
      asked = performance.now()
      if (running || over) return
      running = true
      run()
    },
    drop() {
      over = true
      decoder.close()
    },
  }
}

// Resolves to nothing when the file is an ordinary still picture.
export function openMoving(file, most) {
  if (isVideo(file.type)) return openVideo(file)
  return /^image\/(gif|webp|apng|png|avif)$/.test(file.type) ? openAnimation(file, most) : null
}
