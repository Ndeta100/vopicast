import { isCard } from './scene.mjs'
import { palettes } from './slates.mjs'

// How one scene becomes the next. The old picture is kept once and drawn over the new scene for a
// moment, so a change costs one or two extra pictures per frame and nothing afterwards.
export const transitions = ['Automatic', 'Fade', 'Slide', 'Zoom', 'Sweep', 'Cut']
const lasts = { Fade: 260, Slide: 420, Zoom: 380, Sweep: 560, Cut: 0 }

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

// Automatic picks what fits the moment: a sweep of color around title cards, a zoom towards or away
// from the full camera, and a short fade between scenes that look alike.
export function chooseTransition(from, to, { transition = 'Automatic', quick } = {}) {
  // Leaving something private, such as a desktop after a game closed, has to be immediate.
  if (!from || from === to || quick) return 'Cut'
  if (transition !== 'Automatic' && transitions.includes(transition)) return transition
  if (isCard(from) || isCard(to)) return 'Sweep'
  if (from === 'camera' || to === 'camera') return 'Zoom'
  return 'Fade'
}
export const lengthOf = (kind) => lasts[kind] ?? 0

// Draws what is left of the old picture. t goes from 0 to 1.
export function paintTransition(ctx, before, kind, t, { w, h }, theme = 'Tide') {
  if (t >= 1 || kind === 'Cut') return
  ctx.save()
  if (kind === 'Slide') {
    const x = -w * ease(t)
    ctx.drawImage(before, x, 0, w, h)
    // A soft edge, so the old picture seems to lie on top of the new one.
    const edge = ctx.createLinearGradient(x + w, 0, x + w + 40, 0)
    edge.addColorStop(0, '#00000070')
    edge.addColorStop(1, '#00000000')
    ctx.fillStyle = edge
    ctx.fillRect(x + w, 0, 40, h)
  } else if (kind === 'Zoom') {
    const s = 1 + 0.16 * ease(t)
    ctx.globalAlpha = 1 - ease(t)
    ctx.drawImage(before, (w - w * s) / 2, (h - h * s) / 2, w * s, h * s)
  } else if (kind === 'Sweep') {
    const colors = palettes[theme] ?? palettes.Tide
    const lean = h * 0.28
    const band = w * 0.34
    // The band starts and ends outside the picture.
    const front = -band - lean + (w + band + 2 * lean) * ease(t)
    const slanted = (left, right) => {
      ctx.beginPath()
      ctx.moveTo(left + lean, 0)
      ctx.lineTo(right + lean, 0)
      ctx.lineTo(right, h)
      ctx.lineTo(left, h)
      ctx.closePath()
    }
    ctx.save()
    slanted(front + band - 1, w + lean + band)
    ctx.clip()
    ctx.drawImage(before, 0, 0, w, h)
    ctx.restore()
    for (const [from, to, color] of [
      [0, 0.16, colors[3]],
      [0.16, 0.6, colors[2]],
      [0.6, 1, colors[1]],
    ]) {
      ctx.fillStyle = color
      // One pixel of overlap hides the seams.
      slanted(front + band * from, front + band * to + 1)
      ctx.fill()
    }
  } else {
    ctx.globalAlpha = 1 - t
    ctx.drawImage(before, 0, 0, w, h)
  }
  ctx.restore()
}
