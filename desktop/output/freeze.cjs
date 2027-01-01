// What the window was doing when it stopped, in one line for the problem log. Only numbers and the
// kind of scene, because people may send the log to someone who helps them.
const count = (value) => (Number.isFinite(value) ? Math.round(value) : '?')
const seconds = (ms) => (Number.isFinite(ms) ? (ms / 1000).toFixed(1) + ' s' : '?')
const scenes = ['intro', 'break', 'end', 'mix', 'duo', 'screen', 'camera']

function describeFreeze({ now, wrote, doing, metrics = [] }) {
  const parts = [`nothing sent for ${seconds(now - wrote)}`]
  if (doing) {
    const { scene, hidden, picture, sound, queue, dropped } = doing.said
    parts.push(
      // A recent answer means the window still runs, and only its pictures or sound got stuck.
      `window last answered ${seconds(now - doing.at)} ago`,
      `scene ${scenes.includes(scene) ? scene : 'own'} for ${seconds(now - doing.since)}`,
      `last picture ${count(picture)} ms and sound ${count(sound)} ms before that answer`,
      `${count(queue)} pictures waiting, ${count(dropped)} skipped`,
    )
    if (hidden) parts.push('window hidden')
  } else parts.push('the window never said what it was doing')
  for (const { type, memory, cpu } of metrics)
    if (type === 'Tab' || type === 'GPU')
      parts.push(
        `${type === 'Tab' ? 'window' : 'graphics'} ${count(memory?.workingSetSize / 1024)} MB, ${count(cpu?.percentCPUUsage)}% processor`,
      )
  return parts.join('; ')
}

// Remembers the newest answer, and since when its scene is shown.
function remember(before, said, now) {
  if (!said || typeof said !== 'object') return before
  return { said, at: now, since: before?.said.scene === said.scene ? before.since : now }
}
module.exports = { describeFreeze, remember }
