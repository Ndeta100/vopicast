import { findLayout } from './layouts.mjs'

// Drawn on top of every scene: the logo, recent chat and the current alert.
const MARGIN = 32
const CHAT_WIDTH = 380
const CHAT_LIFE = 30000
export const ALERT_LIFE = 7000
const font = '"Segoe UI", Arial'
const symbols = { cheer: '◆', raid: '➤', gift: '✚', sub: '★' }

const clamp = (n) => Math.min(1, Math.max(0, n))
const soft = (n) => 1 - (1 - clamp(n)) ** 3

export function logoBox({ logoCorner, logoSize }, { width, height }) {
  const scale = logoSize / Math.max(width, height)
  const w = width * scale,
    h = height * scale
  return {
    x: /left/i.test(logoCorner) ? MARGIN : 1280 - MARGIN - w,
    y: /top/i.test(logoCorner) ? MARGIN : 720 - MARGIN - h,
    w,
    h,
  }
}

export function wrap(measure, text, width, limit) {
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const joined = line ? line + ' ' + word : word
    if (measure(joined) <= width) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    line = word
    // Break up a word that is wider than the whole box.
    while (measure(line) > width) {
      let fit = line.length - 1
      while (fit > 1 && measure(line.slice(0, fit)) > width) fit--
      lines.push(line.slice(0, fit))
      line = line.slice(fit)
    }
  }
  if (line) lines.push(line)
  if (lines.length <= limit) return lines
  return [...lines.slice(0, limit - 1), lines[limit - 1].replace(/.?$/, '…')]
}

// Text is slow to draw, so each message is drawn once onto a sheet and copied from there.
// The sheet has a fixed number of slots that are used again and again. A new picture for every
// message made a busy chat use more and more graphics memory.
export const CHAT_SLOTS = 6
const SLOT = 120
const LINES = 3
const DETAIL = 1.5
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

function paintChat(ctx, options, messages, logo, now, spot) {
  const duo = options.scene === 'duo'
  const camera = options.scene === 'mix' && options.x < 0.5
  const right = options.scene !== 'mix' || camera
  let x = right ? 1280 - MARGIN - CHAT_WIDTH : MARGIN
  let y = 720 - MARGIN
  let top = duo ? 356 : 220
  if (spot) {
    // A scene of your own says where chat goes and how wide it is.
    const scale = (spot.w * 12.8) / CHAT_WIDTH
    ctx.scale(scale, scale)
    x = (spot.x * 12.8) / scale
    y = ((spot.y + spot.h) * 7.2) / scale
    top = (spot.y * 7.2) / scale
  } else {
    // Leave room for anything already in this corner.
    if (options.lower && options.scene === 'mix') y = 600
    if (logo && /bottom/i.test(options.logoCorner) && /right/i.test(options.logoCorner) === right)
      y = Math.min(y, logo.y - 12)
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

function paintAlert(ctx, alert, now) {
  const age = now - alert.at
  if (age > ALERT_LIFE) return
  const shown = Math.min(soft(age / 450), soft((ALERT_LIFE - age) / 350))
  ctx.globalAlpha = shown
  ctx.translate(640, 34 - 40 * (1 - shown))
  ctx.font = `700 30px ${font}`
  const width = Math.min(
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

export function paintOverlay(ctx, options, overlay, now = performance.now()) {
  const logo = options.logoOn && overlay.logo && logoBox(options, overlay.logo)
  if (logo) ctx.drawImage(overlay.logo, logo.x, logo.y, logo.w, logo.h)
  const spot = findLayout(options, options.scene)?.pieces.find(({ kind }) => kind === 'chat')
  if ((options.chatOnStream || spot) && overlay.messages.length) {
    ctx.save()
    paintChat(ctx, options, overlay.messages, logo, now, spot)
    ctx.restore()
  }
  if (options.alertsOnStream && overlay.alert) {
    ctx.save()
    paintAlert(ctx, overlay.alert, now)
    ctx.restore()
  }
}
