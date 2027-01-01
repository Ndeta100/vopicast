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
        ? 'Selected mic unavailable. Reconnect it or choose another one in the Audio mixer.'
        : 'No compatible mic found. Check Windows Settings → System → Sound → Input.'
    case 'NotReadableError':
      return 'Mic could not start. Close other audio apps and test the input in Windows Sound.'
    case 'AbortError':
      return 'Mic startup was interrupted. Try again.'
    default:
      return 'Mic unavailable. Check the input in Windows Sound and try again.'
  }
}

// Laptops list an infrared camera for signing in, and programs such as OBS add one that is black
// until they run. Neither is what someone means by "my camera", unless they choose it.
const rank = ({ label = '' }) =>
  /\bIR\b|infrared|windows hello/i.test(label)
    ? 2
    : /virtual|obs[- ]camera|snap camera|manycam|xsplit|droidcam source/i.test(label)
      ? 1
      : 0
export const camerasIn = (devices) =>
  devices
    .filter(({ kind, deviceId }) => kind === 'videoinput' && deviceId)
    .map((device, at) => ({ device, at }))
    .sort((a, b) => rank(a.device) - rank(b.device) || a.at - b.at)
    .map(({ device }) => device)
// Opens the chosen camera, or the one people mean when nothing is chosen.
export async function openCamera(options) {
  let { cameraId } = options
  if (!cameraId) {
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => [])
    const [best] = camerasIn(all)
    // Only when the first camera of Windows is an infrared or a virtual one.
    if (best && best.deviceId !== all.find(({ kind }) => kind === 'videoinput')?.deviceId)
      cameraId = best.deviceId
  }
  const video = cameraSettings({ ...options, cameraId })
  return within(15000, navigator.mediaDevices.getUserMedia({ video }), (stream) =>
    stream.getTracks().forEach((track) => track.stop()),
  )
}
export const cameraName = ({ label }, i = 0) =>
  label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '').trim() || 'Camera ' + (i + 1)

// What went wrong, in words that say what to do. "fix" names a button.
export function cameraFailure(error, chosen) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        text: 'Windows blocks the camera. Allow desktop apps to use it, then try again.',
        fix: 'privacy',
      }
    case 'NotFoundError':
    case 'OverconstrainedError':
      return chosen
        ? { text: 'The camera you chose is not connected.', fix: 'other' }
        : { text: 'No camera found. Plug one in, or switch it on if it has a button.' }
    case 'NotReadableError':
    case 'AbortError':
      return {
        text: 'Your camera did not start. Close other apps that may use it, such as Teams, Discord or OBS.',
        fix: 'again',
      }
    case 'TimeoutError':
      return {
        text: 'Your camera is on but sends no picture. Unplug it and plug it in again.',
        fix: 'again',
      }
    default:
      return { text: 'Your camera did not start. Unplug it and plug it in again.', fix: 'again' }
  }
}
// Some cameras never answer. Without a limit the button would wait forever.
export function within(ms, promise, late = () => {}) {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => {
      promise.then(late, () => {})
      reject(new DOMException('No answer', 'TimeoutError'))
    }, ms)
  })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}
