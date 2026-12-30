// Everything is drawn in these units, whatever the quality. Phone apps such as TikTok lay their own
// buttons and comments over a tall picture, so logo, chat and alerts keep out of the top and bottom.
const WIDE = { w: 1280, h: 720, top: 32, bottom: 32 }
const TALL = { w: 720, h: 1280, top: 140, bottom: 290 }
export const frameOf = (options) => (options.tall ? TALL : WIDE)

// How far down the camera reaches in a tall picture, with the game below it.
export const SPLIT = { min: 260, max: 640, reset: 400 }
export const splitOf = ({ tallCamera }) =>
  Math.min(SPLIT.max, Math.max(SPLIT.min, Number(tallCamera) || SPLIT.reset))

// The four sizes in use are 1280 and 1920 wide, or 720 and 1080 wide when tall.
export const heightOf = (width) => (width > 1080 ? (width * 9) / 16 : (width * 16) / 9)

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
