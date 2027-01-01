// Which microphone is meant, in words people know it by. Windows calls one "Microphone (Blue Yeti)",
// and Chromium adds "Default - " in front and the maker's number behind.
const plain = (label = '') =>
  label
    .replace(/^(Default|Communications) - /, '')
    .replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')
    .trim()
export function micName(label) {
  const whole = plain(label)
  const inside = /\((.+)\)$/.exec(whole)?.[1]
  // Windows counts devices it has seen before, as in "2- Blue Yeti".
  return inside?.replace(/^\d+- /, '') || whole || 'Microphone'
}

const roles = ['default', 'communications']
// Programs that pretend to be a microphone, and a headset's phone mode, which makes all of its sound
// poor. Nobody means those when they plug something in, but they can still be chosen in Settings.
const odd = /virtual|stereo mix|cable output|steam streaming|hands-?free/i
export const realMics = (devices) =>
  devices.filter(
    ({ kind, deviceId, label }) =>
      kind === 'audioinput' && deviceId && !roles.includes(deviceId) && !odd.test(label),
  )

// The one built into a webcam stands far away and hears the whole room.
export function isCameraMic(mic, devices) {
  if (!mic) return false
  if (/webcam|camera/i.test(mic.label)) return true
  const cameras = devices.filter(({ kind }) => kind === 'videoinput')
  const words = micName(mic.label)
    .replace(/\b(microphone|mic|audio)\b/gi, '')
    .trim()
    .toLowerCase()
  return cameras.some(
    ({ groupId, label }) =>
      (!!groupId && groupId === mic.groupId) ||
      (words.length > 3 && plain(label).toLowerCase().includes(words)),
  )
}

// The microphone in use, and a better one when it is a webcam's and something else is connected.
export function describeMic({ deviceId, label }, devices) {
  const known = devices.find((d) => d.kind === 'audioinput' && d.deviceId === deviceId)
  const mic = { deviceId, label: known?.label || label || '', groupId: known?.groupId }
  const camera = isCameraMic(mic, devices)
  const better =
    camera && realMics(devices).find((d) => d.deviceId !== deviceId && !isCameraMic(d, devices))
  return {
    name: micName(mic.label),
    camera,
    better: better ? { deviceId: better.deviceId, name: micName(better.label) } : null,
  }
}

// Every microphone to choose from, also the unusual ones, and what the Windows default means now.
export function micChoices(devices, chosen, inUse) {
  const all = devices.filter(({ kind, deviceId }) => kind === 'audioinput' && deviceId)
  const inputs = all.filter(({ deviceId }) => !roles.includes(deviceId))
  const short = inputs.map(({ label }) => micName(label))
  const choices = inputs.map(({ deviceId, label }, i) => ({
    deviceId,
    // Two with the same name need all that Windows says about them.
    name: !label
      ? 'Microphone ' + (i + 1)
      : short.indexOf(short[i]) === short.lastIndexOf(short[i])
        ? short[i]
        : plain(label),
  }))
  if (chosen && !inputs.some(({ deviceId }) => deviceId === chosen))
    choices.push({ deviceId: chosen, name: 'Not connected' })
  // While it is on, the one really open counts, because Windows can change its default meanwhile.
  const label = all.find(({ deviceId }) => deviceId === 'default')?.label
  const now = (!chosen && inUse?.name) || (label && micName(label))
  return { choices, standard: 'Windows default' + (now ? ` (${now})` : '') }
}

// What was just plugged in. Nothing is new in the first list.
export function pluggedIn(before, devices, current) {
  if (!before) return null
  const found = realMics(devices).find(
    ({ deviceId }) => deviceId !== current && !before.includes(deviceId),
  )
  // A webcam brings its microphone along, which is rarely the reason to plug it in.
  return found && !isCameraMic(found, devices)
    ? { deviceId: found.deviceId, name: micName(found.label) }
    : null
}
