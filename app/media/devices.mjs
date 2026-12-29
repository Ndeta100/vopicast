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
    noiseSuppression: options.voice,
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
