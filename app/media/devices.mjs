export function cameraSettings(options) {
  const height = Number(options.cameraHeight) || 1080
  return {
    ...(options.cameraId ? { deviceId: { exact: options.cameraId } } : {}),
    width: { ideal: Math.round((height * 16) / 9) },
    height: { ideal: height },
    frameRate: { ideal: options.cameraFps || 30, max: 60 },
  }
}
export function micSettings(options) {
  return {
    ...(options.micId ? { deviceId: { exact: options.micId } } : {}),
    sampleRate: { ideal: 48000 },
    channelCount: { ideal: 1 },
    noiseSuppression: options.voice && !options.aiNoise,
    // "all" removes everything this PC plays, such as your own stream open in a browser.
    // Plain true only removes sound made by Vopicast itself.
    echoCancellation: options.voice ? { ideal: 'all' } : false,
    autoGainControl: options.voice && options.autoGain !== false,
  }
}
// Sound from the PC as it is. Without this it is treated like a phone call: one channel, with the
// crowd taken out as noise and the volume moved up and down.
export const pcSound = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 2,
}
// "Default" can point at another device later, so find the real one behind it.
export function realDevice({ deviceId, groupId }, known) {
  if (deviceId && deviceId !== 'default' && deviceId !== 'communications') return deviceId
  const same = known.filter(
    (d) =>
      d.kind === 'audioinput' &&
      d.groupId === groupId &&
      d.deviceId !== 'default' &&
      d.deviceId !== 'communications',
  )
  return groupId && same.length === 1 ? same[0].deviceId : ''
}
export function db(value) {
  return Math.round(20 * Math.log10(Math.max(0.00001, value)))
}

// What Windows calls the chosen microphone. Chromium adds the maker's number to USB devices.
// Empty means the Windows default and null means it is gone.
export function nativeName(id, known) {
  if (!id || id === 'default') return ''
  const inputs = known.filter(({ kind }) => kind === 'audioinput')
  let found = inputs.find(({ deviceId }) => deviceId === id)
  if (id === 'communications')
    found = inputs.find(
      ({ deviceId, groupId }) =>
        groupId === found?.groupId && !['default', 'communications'].includes(deviceId),
    )
  return found?.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || null
}

export function micFailure(error, selected, native = false) {
  if (native && error?.name === 'NotReadableError')
    return 'WASAPI could not start. Check this input in Windows Sound or disable WASAPI in Settings.'
  switch (error?.name) {
    case 'NoiseProcessorError':
      return 'AI noise suppression could not start. Disable it in Settings and try again.'
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Mic access blocked. Allow desktop apps in Windows Settings → Privacy & security → Microphone.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return selected
        ? 'Selected mic unavailable. Reconnect it or choose Default in Settings.'
        : 'No compatible mic found. Check Windows Settings → System → Sound → Input.'
    case 'NotReadableError':
      return 'Mic could not start. Close other audio apps and test the input in Windows Sound.'
    case 'AbortError':
      return 'Mic startup was interrupted. Try again.'
    default:
      return 'Mic unavailable. Check the input in Windows Sound and try again.'
  }
}
