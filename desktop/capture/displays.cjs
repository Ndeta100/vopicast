// Which monitor something is on, for people with more than one.
const { screen } = require('electron')

// The monitor of a shared screen, or nothing when it is gone. Never another one: viewers would see
// a screen that nobody chose.
function displayOf({ display_id }, all = screen.getAllDisplays()) {
  if (display_id) return all.find(({ id }) => String(id) === display_id)
  return all.length === 1 ? all[0] : undefined
}
// What the Windows helpers need to find a window or screen, or null.
function placeOf(source, all, toPixels = (point) => screen.dipToScreenPoint(point)) {
  const [kind, number] = source.id.split(':')
  if (kind === 'window') return ['window', number]
  const display = displayOf(source, all)
  if (!display) return null
  const { x, y, width, height } = display.bounds
  const middle = toPixels({ x: x + width / 2, y: y + height / 2 })
  return ['screen', String(Math.round(middle.x)), String(Math.round(middle.y))]
}
// "Screen 1" says little when there are two, so add which one it is.
function nameOf(source, all = screen.getAllDisplays(), main = screen.getPrimaryDisplay().id) {
  const display = source.id.startsWith('screen:') && all.length > 1 && displayOf(source, all)
  if (!display) return source.name
  const { size, scaleFactor, label } = display
  const [width, height] = [size.width, size.height].map((n) => Math.round(n * scaleFactor))
  return [display.id === main ? 'Main screen' : source.name, label, `${width} × ${height}`]
    .filter(Boolean)
    .join(' · ')
}
module.exports = { displayOf, placeOf, nameOf }
