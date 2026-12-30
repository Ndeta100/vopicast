// Finds what a game keeps drawing at the edges: scores, buttons, names. A very wide screen loses its
// sides in a 16:9 picture, and whatever stands there would be lost to viewers. Such things stand
// still with sharp outlines while the game behind them moves, and that is what this looks for.
export const ROWS = 480
const CELL = 8
// How many looks something has to stand still, and how much of the game has to move meanwhile.
const STILL = 4
const SHARP = 34
const SAME = 9
const MOVED = 0.1
const KEEP = 0.4
const LEAST = 4

// Looks at one strip of the screen, given as grey values.
export function createFinder(width, height) {
  const size = width * height
  const still = new Uint8Array(size)
  const across = Math.ceil(width / CELL)
  const down = Math.ceil(height / CELL)
  const motion = []
  let before = null
  return (grey) => {
    // Words have outlines in both directions. An empty bar across the whole screen has one.
    const upright = new Uint8Array(across * down)
    const level = new Uint8Array(across * down)
    let moved = 0,
      outlines = 0,
      steady = 0
    for (let y = 1; before && y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x
        const change = Math.abs(grey[i] - before[i])
        if (change > SAME) moved++
        const sideways = Math.abs(grey[i + 1] - grey[i - 1])
        const updown = Math.abs(grey[i + width] - grey[i - width])
        const sharp = sideways + updown > SHARP
        if (sharp) outlines++
        still[i] = sharp && change <= SAME ? Math.min(250, still[i] + 1) : 0
        if (still[i] < STILL) continue
        steady++
        const cell = ((y / CELL) | 0) * across + ((x / CELL) | 0)
        if (sideways > SHARP / 2) upright[cell]++
        if (updown > SHARP / 2) level[cell]++
      }
    before = Uint8Array.from(grey)
    motion.push(moved / size)
    if (motion.length > STILL) motion.shift()
    const busy = motion.length === STILL && motion.reduce((a, b) => a + b) / STILL >= MOVED
    // When most outlines stand still, the whole view does, and nothing says what belongs to the game.
    if (!busy || steady > outlines * KEEP) return null
    return boxOf((n) => upright[n] >= LEAST && level[n] >= LEAST, across, down, width, height)
  }
}

// The box around everything found, from 0 to 1. A lone cell is chance; words and frames have neighbours.
function boxOf(full, across, down, width, height) {
  const has = (x, y) => x >= 0 && y >= 0 && x < across && y < down && full(y * across + x)
  let box = null
  for (let y = 0; y < down; y++)
    for (let x = 0; x < across; x++) {
      if (!has(x, y)) continue
      let friends = 0
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) friends += has(x + dx, y + dy)
      if (friends < 3) continue
      box ??= { left: 1, top: 1, right: 0, bottom: 0 }
      box.left = Math.min(box.left, (x * CELL) / width)
      box.top = Math.min(box.top, (y * CELL) / height)
      box.right = Math.max(box.right, Math.min(1, ((x + 1) * CELL) / width))
      box.bottom = Math.max(box.bottom, Math.min(1, ((y + 1) * CELL) / height))
    }
  return box
}

// What the picture shows when it is filled, as a part of the screen.
export function cutOf({ videoWidth: w, videoHeight: h }, shape = 16 / 9) {
  const wide = Math.min(1, (h * shape) / w)
  const high = Math.min(1, w / shape / h)
  return {
    left: (1 - wide) / 2,
    right: (1 + wide) / 2,
    top: (1 - high) / 2,
    bottom: (1 + high) / 2,
  }
}

const SIDES = ['left', 'top', 'right', 'bottom']
const outer = (side, a, b) => (side === 'left' || side === 'top' ? Math.min(a, b) : Math.max(a, b))
const inner = (side, a, b) => (side === 'left' || side === 'top' ? Math.max(a, b) : Math.min(a, b))
const join = (pick, a, b) =>
  Object.fromEntries(SIDES.map((side) => [side, pick(side, a[side], b[side])]))

const TIMES = 3
const HOLD = 45000
const LONGEST = 720000
// Decides how much has to be seen. It opens quickly, and closes only after a long quiet time that
// gets longer whenever it turns out to be wrong, so the picture never goes in and out.
export function createReach(cut) {
  let recent = [],
    now = cut,
    hold = HOLD,
    until = 0,
    closed = false
  const far = (a, b) => SIDES.some((side) => Math.abs(a[side] - b[side]) > 0.012)
  return (seen, time) => {
    recent = [...recent, seen ? join(outer, seen, cut) : cut].slice(-TIMES)
    // The least of the last looks, so that one mistaken look changes nothing.
    const sure = recent.length < TIMES ? cut : recent.reduce((a, b) => join(inner, a, b))
    const wanted = join(outer, sure, now)
    if (far(wanted, now)) {
      if (closed) hold = Math.min(LONGEST, hold * 4)
      closed = false
      now = wanted
      until = time + hold
      return now
    }
    // Something still stands close to the present edge.
    if (far(now, cut) && !far(join(outer, sure, cut), now)) until = time + hold
    if (time < until || !far(now, cut)) return now
    closed = true
    now = sure
    until = time + hold
    return now
  }
}

const EASE = 650
// The part that has to be seen at this moment, on its way from the last one to the next.
export function needNow(need, time = performance.now()) {
  if (!need) return null
  const { from, to, at } = need
  const way = Math.min(1, Math.max(0, (time - at) / EASE))
  const share = way * way * (3 - 2 * way)
  return Object.fromEntries(
    SIDES.map((side) => [side, from[side] + (to[side] - from[side]) * share]),
  )
}

const EVERY = 400
// Words usually stand on a button that is a little larger.
const MARGIN = 0.022
async function glance(video, { x, y, w, h }, width, height) {
  const small = await createImageBitmap(video, x, y, w, h, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: 'medium',
  })
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  ctx.drawImage(small, 0, 0)
  small.close()
  const { data } = ctx.getImageData(0, 0, width, height)
  const grey = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < grey.length; i++, p += 4)
    grey[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8
  return grey
}

// The strips a filled picture leaves out: left and right of a wide screen, above and below others.
export function stripsOf({ videoWidth: w, videoHeight: h }, cut) {
  const scale = Math.min(1, ROWS / h)
  const strip = (x, y, width, height) => ({
    part: { x: Math.round(x), y: Math.round(y), w: Math.round(width), h: Math.round(height) },
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  })
  const [side, above] = [cut.left * w, cut.top * h]
  return [
    ...(side * scale >= CELL * 2 ? [strip(0, 0, side, h), strip(w - side, 0, side, h)] : []),
    ...(above * scale >= CELL * 2 ? [strip(0, 0, w, above), strip(0, h - above, w, above)] : []),
  ]
}

// Keeps screen.need up to date while the picture is filled by itself.
export function watchEdges(video, { wanted, changed, look = glance }) {
  let timer,
    stopped = false,
    size = '',
    parts = [],
    reach = null
  function reset() {
    const cut = cutOf(video)
    parts = stripsOf(video, cut).map((strip) => ({
      ...strip,
      find: createFinder(strip.width, strip.height),
    }))
    reach = { cut, next: createReach(cut) }
  }
  async function turn() {
    try {
      const { videoWidth: w, videoHeight: h } = video
      const key = w + '×' + h
      if (!wanted() || !w) {
        if (video.need) {
          video.need = null
          changed(null)
        }
        size = ''
      } else if (video.readyState >= 2) {
        if (key !== size) {
          video.need = null
          reset()
          size = key
        }
        let seen = null
        for (const { part, width, height, find } of parts) {
          const box = find(await look(video, part, width, height))
          if (!box) continue
          const place = {
            left: (part.x + box.left * part.w) / w - MARGIN,
            right: (part.x + box.right * part.w) / w + MARGIN,
            top: (part.y + box.top * part.h) / h - MARGIN,
            bottom: (part.y + box.bottom * part.h) / h + MARGIN,
          }
          for (const side of SIDES) place[side] = Math.min(1, Math.max(0, place[side]))
          seen = seen ? join(outer, seen, place) : place
        }
        if (stopped) return
        const time = performance.now()
        const to = reach.next(seen, time)
        if (to !== (video.need?.to ?? reach.cut)) {
          video.need = { from: needNow(video.need, time) ?? reach.cut, to, at: time }
          changed(to)
        }
      }
    } catch {}
    if (!stopped) timer = setTimeout(turn, EVERY)
  }
  turn()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
