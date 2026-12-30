// Notices a camera that stands still or crawls, so its owner hears about it before viewers do.
// The count of pictures goes on while the window is minimized, unlike other ways to look.
const EVERY = 2000
const STILL = 3
const SLOW = 13

// Takes the number of pictures so far and says 'still' or 'slow', each once in a row.
export function createPulse() {
  let last = null,
    still = 0,
    rates = []
  return (count, now) => {
    const before = last
    last = { count, now }
    if (!before) return ''
    const came = count - before.count
    still = came ? 0 : still + 1
    if (still === STILL) return 'still'
    // The first seconds of a camera are never even.
    rates = came ? [...rates, (came * 1000) / (now - before.now)].slice(-6) : []
    if (rates.length < 6 || rates.some((rate) => rate > SLOW)) return ''
    rates = []
    return 'slow'
  }
}
export function watchPulse(video, tell) {
  const pulse = createPulse()
  const timer = setInterval(() => {
    const word = pulse(video.getVideoPlaybackQuality().totalVideoFrames, performance.now())
    if (word) tell(word)
  }, EVERY)
  return () => clearInterval(timer)
}
