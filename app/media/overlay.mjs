import { frameOf, splitOf, wrap } from './frame.mjs'
import { findLayout } from './layouts.mjs'
import { cards, palettes } from './slates.mjs'
import { noteBox, placed, spotOf } from './spots.mjs'
import { clock, linkAt, places, timerShows } from './widgets.mjs'

// Drawn on top of every scene: the logo, recent chat and the current alert.
const MARGIN = 32
const CHAT_WIDTH = 380
const CHAT_LIFE = 30000
export const ALERT_LIFE = 7000
const font = '"Segoe UI", Arial'
const symbols = { cheer: '◆', raid: '➤', gift: '✚', sub: '★' }

const clamp = (n) => Math.min(1, Math.max(0, n))
const soft = (n) => 1 - (1 - clamp(n)) ** 3

export function logoBox(options, { width, height }) {
  const { logoCorner, logoSize } = options
  const frame = frameOf(options)
  const scale = logoSize / Math.max(width, height)
  const w = width * scale,
    h = height * scale
  return (
    placed(options, 'logo', w, h) ?? {
      x: /left/i.test(logoCorner) ? MARGIN : frame.w - MARGIN - w,
      y: /top/i.test(logoCorner) ? frame.top : frame.h - frame.bottom - h,
      w,
      h,
    }
  )
}

// Text is slow to draw, so each message is drawn once onto a sheet and copied from there.
// The sheet has a fixed number of slots that are used again and again. A new picture for every
// message made a busy chat use more and more graphics memory.
export const CHAT_SLOTS = 6
const SLOT = 120
const LINES = 3
const DETAIL = 1.5
// Goals and countdowns can be made larger, and are drawn anew only when their words change.
const FINE = 3
let sheet
const slots = Array(CHAT_SLOTS).fill(null)

function place(message, messages) {
  let index = slots.findIndex((slot) => slot?.message === message)
  if (index >= 0) return slots[index]
  index = slots.findIndex((slot) => !slot || !messages.includes(slot.message))
  if (index < 0) return null
  if (!sheet) {
    const canvas = document.createElement('canvas')
    canvas.width = CHAT_WIDTH * DETAIL
    canvas.height = SLOT * CHAT_SLOTS * DETAIL
    sheet = canvas.getContext('2d')
    sheet.scale(DETAIL, DETAIL)
  }
  const top = index * SLOT
  sheet.clearRect(0, top, CHAT_WIDTH, SLOT)
  sheet.font = `400 20px ${font}`
  const lines = wrap((text) => sheet.measureText(text).width, message.text, CHAT_WIDTH - 28, LINES)
  const height = 42 + lines.length * 26
  sheet.fillStyle = '#0a0e18d9'
  sheet.beginPath()
  sheet.roundRect(0, top, CHAT_WIDTH, height, 12)
  sheet.fill()
  sheet.font = `700 18px ${font}`
  sheet.fillStyle = message.color
  sheet.fillText(message.name, 14, top + 26, CHAT_WIDTH - 28)
  sheet.font = `400 20px ${font}`
  sheet.fillStyle = '#ffffff'
  lines.forEach((line, i) => sheet.fillText(line, 14, top + 52 + i * 26))
  return (slots[index] = { message, top, height })
}

function paintChat(ctx, options, messages, logo, now, spot, taken) {
  const { tall } = options
  const frame = frameOf(options)
  const duo = options.scene === 'duo'
  const camera = options.scene === 'mix' && options.x < 0.5
  const right = !tall && (options.scene !== 'mix' || camera)
  let x = right ? frame.w - MARGIN - CHAT_WIDTH : MARGIN
  let y = frame.h - frame.bottom
  let top = tall ? (Object.hasOwn(cards, options.scene) ? 800 : 640) : duo ? 356 : 220
  if (spot) {
    // A scene of your own says where chat goes and how wide it is.
    const [px, py] = [frame.w / 100, frame.h / 100]
    const scale = (spot.w * px) / CHAT_WIDTH
    ctx.scale(scale, scale)
    x = (spot.x * px) / scale
    y = ((spot.y + spot.h) * py) / scale
    top = (spot.y * py) / scale
  } else {
    // Leave room for anything already in this corner.
    const label = options.lower && !spotOf(options, 'label')
    if (label && tall) y = 900
    else if (label && options.scene === 'mix') y = 600
    if (
      logo &&
      !spotOf(options, 'logo') &&
      /bottom/i.test(options.logoCorner) &&
      /right/i.test(options.logoCorner) === right
    )
      y = Math.min(y, logo.y - 12)
    y = Math.min(y, taken[right ? 'Bottom right' : 'Bottom left'] ?? y)
    noteBox('chat', x, y - CHAT_ROOM, CHAT_WIDTH, CHAT_ROOM)
  }
  for (const message of messages.toReversed()) {
    const age = now - message.at
    if (age > CHAT_LIFE) break
    const slot = place(message, messages)
    if (!slot) break
    const { top: from, height } = slot
    y -= height
    if (y < top) break
    ctx.globalAlpha = Math.min(soft(age / 250), clamp((CHAT_LIFE - age) / 800))
    const cut = [0, from * DETAIL, CHAT_WIDTH * DETAIL, height * DETAIL]
    ctx.drawImage(sheet.canvas, ...cut, x, y, CHAT_WIDTH, height)
    y -= 8
  }
}

// Goal, countdown, newest supporter and links. Each is drawn once and copied until its words change.
const drawn = new Map()
function card(id, content, width, height, draw) {
  const key = JSON.stringify(content)
  const old = drawn.get(id)
  if (old?.key === key) return old
  const canvas = old?.canvas ?? new OffscreenCanvas(1, 1)
  // A new size also clears it.
  Object.assign(canvas, { width: Math.ceil(width * FINE), height: Math.ceil(height * FINE) })
  const ctx = canvas.getContext('2d')
  ctx.setTransform(FINE, 0, 0, FINE, 0, 0)
  ctx.fillStyle = '#0a0e18e6'
  ctx.beginPath()
  ctx.roundRect(0, 0, width, height, 16)
  ctx.fill()
  draw(ctx)
  const made = { key, canvas, width, height }
  drawn.set(id, made)
  return made
}
const ruler = () => (drawn.ruler ??= new OffscreenCanvas(1, 1).getContext('2d'))
function long(text, style) {
  ruler().font = style
  return ruler().measureText(text).width
}
function pair(id, small, large, accent, size = 26, room = '') {
  const [a, b] = [`600 17px ${font}`, `700 ${size}px ${font}`]
  const width = Math.min(400, Math.max(long(small, a), long(room || large, b)) + 36)
  return card(id, [small, large, accent, width], width, 40 + size * 1.15, (ctx) => {
    ctx.font = a
    ctx.fillStyle = accent
    ctx.fillText(small, 18, 28, width - 36)
    ctx.font = b
    ctx.fillStyle = '#ffffff'
    ctx.fillText(large, 18, 32 + size, width - 36)
  })
}
function widgets(options, now) {
  const accent = palettes[options.theme]?.[3] ?? palettes.Tide[3]
  const list = []
  // A countdown that stands still would be wrong, so it is left out of still pictures.
  if (timerShows(options, now) && !options.still) {
    const left = clock(options.timerEnd - now)
    const big = Object.hasOwn(cards, options.scene)
    // As wide as the widest digits, so it does not tremble.
    const made = pair(
      'timer' + big,
      options.timerText || 'Countdown',
      left,
      accent,
      big ? 64 : 40,
      left.replace(/\d/g, '0'),
    )
    list.push([options.timerPlace, made, 'timer'])
  }
  if (options.goalOn) {
    const { goalText, goalNow, goalEnd } = options
    const count = `${goalNow} / ${goalEnd}`
    const share = clamp(goalNow / goalEnd)
    const made = card('goal', [goalText, count, accent], 380, 76, (ctx) => {
      ctx.font = `700 21px ${font}`
      ctx.fillStyle = '#ffffff'
      const wide = ctx.measureText(count).width
      ctx.fillText(count, 362 - wide, 34)
      ctx.fillText(goalText || 'Goal', 18, 34, 326 - wide)
      ctx.fillStyle = '#ffffff2e'
      ctx.beginPath()
      ctx.roundRect(18, 48, 344, 12, 6)
      ctx.fill()
      if (!share) return
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.roundRect(18, 48, Math.max(12, 344 * share), 12, 6)
      ctx.fill()
    })
    list.push([options.goalPlace, made, 'goal'])
  }
  if (options.latestOn && options.latestWho)
    list.push([
      options.latestPlace,
      pair('latest', 'Latest supporter', options.latestWho, accent),
      'latest',
    ])
  if (options.linksOn && options.links.length)
    list.push([
      options.linksPlace,
      pair('links', 'Find me here', linkAt(options.links, options.still ? 0 : now), accent, 22),
      'links',
    ])
  return list
}
// Under the face when the camera is on top of a tall picture.
const belowFace = (options) => (options.faceTop ? splitOf(options) + 12 : frameOf(options).top)
function paintWidgets(ctx, options, logo, now) {
  const frame = frameOf(options)
  const mix = options.scene === 'mix'
  // The words of a title card reach far down, so things below them stand a little lower.
  const floor = frame.h - (Object.hasOwn(cards, options.scene) && !options.tall ? 12 : frame.bottom)
  const next = {}
  // A tall picture is too narrow for two side by side, so they share one stack.
  const shared = {}
  // The ones someone moved stand where they were put. The others keep out of each other's way.
  const list = widgets(options, now).filter(([, { canvas, width, height }, id]) => {
    const own = placed(options, id, width, height)
    if (!own) return true
    ctx.drawImage(canvas, own.x, own.y, own.w, own.h)
    noteBox(id, own.x, own.y, own.w, own.h, own.s)
  })
  const label = options.lower && !spotOf(options, 'label')
  for (const place of places) {
    const top = place.startsWith('Top')
    const right = place.endsWith('right')
    let y = top ? (options.tall && mix ? belowFace(options) : frame.top) : floor
    const here = (corner) => corner.toLowerCase() === place.toLowerCase()
    if (!place.endsWith('middle')) {
      if (logo && !spotOf(options, 'logo') && here(options.logoCorner))
        y = top ? logo.y + logo.h + 12 : logo.y - 12
      // The camera and the channel label have their own corners.
      const camera = `${options.y < 0.5 ? 'Top' : 'Bottom'} ${options.x < 0.5 ? 'left' : 'right'}`
      const tall = options.shape === 'Wide' ? (options.size * 9) / 16 : options.size
      if (mix && !options.tall && here(camera))
        y = top
          ? Math.max(y, 20 + options.y * (680 - tall) + tall + 14)
          : Math.min(y, 20 + options.y * (680 - tall) - 14)
      if (label && !top && right === (mix && !options.tall && options.x < 0.5))
        y = Math.min(y, options.tall ? 890 : 600)
    }
    if (options.tall && shared[top] !== undefined)
      y = top ? Math.max(y, shared[top]) : Math.min(y, shared[top])
    for (const [at, { canvas, width, height }, id] of list) {
      if (at !== place) continue
      const x = place.endsWith('left')
        ? MARGIN
        : right
          ? frame.w - MARGIN - width
          : (frame.w - width) / 2
      if (!top) y -= height
      ctx.drawImage(canvas, x, y, width, height)
      noteBox(id, x, y, width, height)
      y += top ? height + 10 : -10
    }
    if (!list.some(([at]) => at === place)) continue
    next[place] = shared[top] = y
  }
  return next
}

function paintAlert(ctx, alert, now, options) {
  const frame = frameOf(options)
  // In a tall picture the face is at the top, so alerts appear where the game begins.
  const y = options.tall && options.scene === 'mix' ? belowFace(options) : frame.top + 2
  const age = now - alert.at
  if (age > ALERT_LIFE) return
  const shown = Math.min(soft(age / 450), soft((ALERT_LIFE - age) / 350))
  ctx.globalAlpha = shown
  ctx.translate(frame.w / 2, y - 40 * (1 - shown))
  ctx.font = `700 30px ${font}`
  const width = Math.min(
    frame.w - 2 * MARGIN,
    720,
    Math.max(ctx.measureText(alert.title).width, ctx.measureText(alert.text).width * 0.72) + 112,
  )
  ctx.fillStyle = '#0a0e18f2'
  ctx.beginPath()
  ctx.roundRect(-width / 2, 0, width, 92, 20)
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#7fb4ff'
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#7fb4ff'
  ctx.fillText(symbols[alert.kind] || symbols.sub, -width / 2 + 42, 57)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#ffffff'
  ctx.fillText(alert.title, -width / 2 + 76, 42, width - 100)
  ctx.font = `400 21px ${font}`
  ctx.fillStyle = '#d3dcf0'
  ctx.fillText(alert.text, -width / 2 + 76, 72, width - 100)
}

// Chat that was moved, in percent of the picture like in a scene of your own.
const CHAT_ROOM = 360
function chatSpot(options) {
  if (!options.chatOnStream) return
  const { w, h } = frameOf(options)
  const box = placed(options, 'chat', CHAT_WIDTH, CHAT_ROOM)
  if (!box) return
  noteBox('chat', box.x, box.y, box.w, box.h, box.s)
  return { x: (box.x * 100) / w, y: (box.y * 100) / h, w: (box.w * 100) / w, h: (box.h * 100) / h }
}

export function paintOverlay(ctx, options, overlay, now = performance.now()) {
  const logo = options.logoOn && overlay.logo && logoBox(options, overlay.logo)
  if (logo) {
    ctx.drawImage(overlay.logo, logo.x, logo.y, logo.w, logo.h)
    noteBox('logo', logo.x, logo.y, logo.w, logo.h, logo.s)
  }
  const taken = paintWidgets(ctx, options, logo, Date.now())
  const spot =
    findLayout(options, options.scene)?.pieces.find(({ kind }) => kind === 'chat') ??
    chatSpot(options)
  if ((options.chatOnStream || spot) && overlay.messages.length) {
    ctx.save()
    paintChat(ctx, options, overlay.messages, logo, now, spot, taken)
    ctx.restore()
  }
  if (options.alertsOnStream && overlay.alert) {
    ctx.save()
    paintAlert(ctx, overlay.alert, now, options)
    ctx.restore()
  }
}
