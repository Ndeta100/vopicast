// Small drawings that stand in for a game, a desktop or a person until the real one is on.
const cache = new Map()

function hills(g, color, base, height, step) {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(0, 360)
  for (let x = 0; x <= 640; x += 8)
    g.lineTo(x, base - Math.sin(x / step) * height - Math.sin(x / (step / 2.7)) * height * 0.35)
  g.lineTo(640, 360)
  g.fill()
}
function panel(g, color, x, y, w, h, r) {
  g.fillStyle = color
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}
function fade(g, colors) {
  const sky = g.createLinearGradient(0, 0, 0, 360)
  colors.forEach((color, i) => sky.addColorStop(i / (colors.length - 1), color))
  g.fillStyle = sky
  g.fillRect(0, 0, 640, 360)
}
const draw = {
  game(g) {
    fade(g, ['#1b1748', '#7a3f9d', '#ff9a76'])
    g.fillStyle = '#ffe3b0'
    g.beginPath()
    g.arc(410, 190, 46, 0, 7)
    g.fill()
    hills(g, '#5b3b86', 235, 34, 70)
    hills(g, '#33276a', 275, 26, 46)
    hills(g, '#171638', 318, 16, 90)
    panel(g, '#0b0e15b0', 22, 20, 150, 16, 8)
    panel(g, '#4fd6ae', 22, 20, 108, 16, 8)
    panel(g, '#0b0e15b0', 22, 43, 104, 10, 5)
    panel(g, '#7fb4ff', 22, 43, 74, 10, 5)
    g.fillStyle = '#0b0e15a0'
    g.beginPath()
    g.arc(580, 58, 38, 0, 7)
    g.fill()
    g.strokeStyle = '#ffffff80'
    g.lineWidth = 3
    g.stroke()
    panel(g, '#ff9e56', 574, 50, 12, 12, 6)
    for (let i = 0; i < 4; i++) panel(g, '#0b0e15a8', 236 + i * 44, 308, 36, 36, 8)
  },
  desk(g) {
    fade(g, ['#14305f', '#3a57b8', '#7d6be0'])
    panel(g, '#0f1420', 58, 40, 524, 280, 14)
    panel(g, '#1d2432', 58, 40, 524, 34, 14)
    ;['#ff9bab', '#ffc46b', '#4fd6ae'].forEach((color, i) =>
      panel(g, color, 76 + i * 18, 52, 10, 10, 5),
    )
    panel(g, '#1d2432', 78, 94, 120, 206, 8)
    for (let i = 0; i < 5; i++) panel(g, '#3b475f', 92, 112 + i * 32, 90 - (i % 3) * 18, 10, 5)
    ;[52, 96, 74, 132, 108, 164].forEach((h, i) =>
      panel(g, i === 5 ? '#4f9dff' : '#34507f', 230 + i * 54, 290 - h, 34, h, 6),
    )
  },
  person(g) {
    fade(g, ['#27304a', '#3d3a63'])
    const glow = g.createRadialGradient(520, 70, 10, 520, 70, 330)
    glow.addColorStop(0, '#ff9e5699')
    glow.addColorStop(1, '#ff9e5600')
    g.fillStyle = glow
    g.fillRect(0, 0, 640, 360)
    g.fillStyle = '#5a6be0'
    g.beginPath()
    g.ellipse(320, 372, 168, 118, 0, 0, 7)
    g.fill()
    panel(g, '#c98f70', 290, 208, 60, 70, 24)
    g.fillStyle = '#e0a888'
    g.beginPath()
    g.ellipse(320, 160, 62, 74, 0, 0, 7)
    g.fill()
    g.fillStyle = '#2a1f33'
    g.beginPath()
    g.ellipse(320, 118, 70, 46, 0, Math.PI, 0)
    g.fill()
    g.strokeStyle = '#121722'
    g.lineWidth = 13
    g.beginPath()
    g.arc(320, 150, 80, Math.PI, 0)
    g.stroke()
    panel(g, '#121722', 230, 142, 26, 50, 12)
    panel(g, '#121722', 384, 142, 26, 50, 12)
  },
}
function sample(name) {
  if (!cache.has(name)) {
    const canvas = new OffscreenCanvas(640, 360)
    draw[name](canvas.getContext('2d', { willReadFrequently: true }))
    // Scenes read the size of a video, so a drawing offers the same.
    cache.set(name, Object.assign(canvas, { videoWidth: 640, videoHeight: 360 }))
  }
  return cache.get(name)
}
export const samples = (kind) => ({
  screen: sample(kind === 'game' ? 'game' : 'desk'),
  camera: sample('person'),
})
