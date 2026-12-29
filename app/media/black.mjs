// Some games show a black picture when their window is shared in full screen. Look at a tiny copy
// now and then, so the person hears about it before their viewers do.
const EVERY = 2000
const TIMES = 3

export function isBlack(pixels) {
  for (let i = 0; i < pixels.length; i += 4)
    if (pixels[i] > 6 || pixels[i + 1] > 6 || pixels[i + 2] > 6) return false
  return true
}

// Calls back once, after several black looks in a row. A short loading screen does not count.
export function watchForBlack(video, onBlack, look = glance) {
  let seen = 0
  const timer = setInterval(() => {
    if (seen >= TIMES || !video.videoWidth) return
    seen = isBlack(look(video)) ? seen + 1 : 0
    if (seen < TIMES) return
    clearInterval(timer)
    onBlack()
  }, EVERY)
  return () => clearInterval(timer)
}

let small
function glance(video) {
  small ??= new OffscreenCanvas(32, 18).getContext('2d', { willReadFrequently: true })
  small.drawImage(video, 0, 0, 32, 18)
  return small.getImageData(0, 0, 32, 18).data
}
