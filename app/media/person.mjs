// Where the person is in the camera picture, for hiding the room behind them.
export const MASK = { width: 256, height: 256 }
const EVERY = 40 // at most 25 times a second
// Slower PCs look less often, so this never takes more than about a third of one processor core.
const REST_PER_WORK = 3
const STALE = 1000
const REST = 15000

let worker = null,
  state = 'off',
  busy = false,
  sent = -Infinity,
  pause = EVERY,
  used = 0,
  found = null,
  whose = null,
  resting,
  empty = 0,
  version = 0,
  round = 0
const listeners = new Set()
export const personState = () => (state === 'on' && empty >= 25 ? 'absent' : state)
export function onPerson(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function turn(next) {
  if (state === next) return
  state = next
  listeners.forEach((fn) => fn(next))
}
function stop(next = 'off') {
  worker?.terminate()
  clearInterval(resting)
  worker = found = whose = null
  empty = 0
  busy = false
  turn(next)
}
// After a failure nothing starts again by itself, so a broken PC is not kept busy.
export const tryAgain = () => state === 'failed' && turn('off')

async function begin() {
  turn('starting')
  try {
    const files = await window.studio?.person?.()
    if (!files) throw Error('Only in the desktop app')
    const address = URL.createObjectURL(new Blob([files.code], { type: 'text/javascript' }))
    const mine = (worker = new Worker(address, { type: 'module' }))
    mine.onerror = () => worker === mine && stop('failed')
    mine.onmessage = ({ data }) => {
      if (worker !== mine) return
      if (data.error) return stop('failed')
      if (data.ready) {
        URL.revokeObjectURL(address)
        return turn('on')
      }
      busy = false
      const wanted = Math.min(200, Math.max(EVERY, data.took * REST_PER_WORK))
      pause += (wanted - pause) * 0.1
      // An outline from another camera says nothing about this one.
      if (data.turn !== round) return
      // One look without anyone is only a turned head.
      const before = personState()
      empty = data.share > 0.01 ? 0 : empty + 1
      if (personState() !== before) listeners.forEach((fn) => fn(state))
      found = { mask: data.mask, part: data.part, at: performance.now(), version: ++version }
    }
    mine.postMessage({ wasm: files.wasm, model: files.model })
    // Frees its memory when no scene has needed it for a while.
    resting = setInterval(() => performance.now() - used > REST && stop(), 5000)
  } catch {
    stop('failed')
  }
}

// The newest outline of this camera, if there is one. Used to light the person and not the wall.
export const outlineOf = (camera, now) =>
  whose === camera && found && now - found.at < STALE ? found : null

// Asks about this picture when there is time, and returns the newest answer. Null means that nobody
// knows where the person is, and then the whole room has to stay hidden.
export function personIn(camera, now = performance.now()) {
  used = now
  if (whose !== camera) {
    whose = camera
    found = null
    round++
  }
  if (state === 'off') begin()
  if (state === 'on' && !busy && now - sent >= pause && camera.readyState >= 2) {
    busy = true
    sent = now
    const mine = worker,
      turn = round,
      part = 1 - (camera.cut || 0)
    // Without the broken bottom that some cameras send. It would hide a person from the detector.
    const { videoWidth: w, videoHeight: h } = camera
    createImageBitmap(camera, 0, 0, w, Math.round(h * part), {
      resizeWidth: MASK.width,
      resizeHeight: MASK.height,
    })
      .then((picture) => {
        if (worker !== mine) return picture.close()
        mine.postMessage({ picture, turn, part }, [picture])
      })
      .catch(() => (busy = false))
  }
  return found && now - found.at < STALE ? found : null
}
