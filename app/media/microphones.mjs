// Which microphone is meant, in words people know it by. Windows calls one "Microphone (Blue Yeti)",
// and Chromium adds "Default - " in front and the maker's number behind.
const plain = (label = '') =>
  label
    .replace(/^(Default|Communications) - /, '')
    .replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')
    .trim()
export function micName(label) {
  const whole = plain(label)
  return /\((.+)\)$/.exec(whole)?.[1] || whole || 'Microphone'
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
