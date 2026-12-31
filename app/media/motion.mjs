// Gentle movement for things in a scene. It is worked out from the clock, so it stays smooth at any
// frame rate, costs no memory, and every copy of the picture shows the same moment.
export const motions = ['None', 'Float', 'Pulse', 'Drift']
const turn = (now, seconds) => Math.sin((now / 1000 / seconds) * 2 * Math.PI)

// Where a piece is right now: moved by x and y, and s times as large. inside grows only what is
// within the frame, like a slow camera move over a photo.
export function motionAt(motion, now, still) {
  if (!still) {
    if (motion === 'Float') return { x: 0, y: turn(now, 5) * 7, s: 1, inside: 1 }
    if (motion === 'Pulse') return { x: 0, y: 0, s: 1 + 0.018 * (1 + turn(now, 3.2)), inside: 1 }
    if (motion === 'Drift') return { x: 0, y: 0, s: 1, inside: 1.08 + 0.08 * turn(now, 24) }
  }
  return { x: 0, y: 0, s: 1, inside: 1 }
}

// The artwork behind a title card wanders very slowly. It is a little larger than the picture, so its
// edges never show.
export function wander(now, still) {
  const room = 0.06
  if (still) return { s: 1, x: 0, y: 0 }
  return {
    s: 1 + room,
    x: (-room / 2) * (1 + turn(now, 31)),
    y: (-room / 2) * (1 + turn(now, 23)),
  }
}
