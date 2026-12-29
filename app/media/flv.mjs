// Minimal FLV writer for one H.264 and one AAC track. Each tag can be sent as soon as it exists.
function tag(type, ms, parts) {
  const size = parts.reduce((n, part) => n + part.length, 0)
  const out = new Uint8Array(15 + size)
  const view = new DataView(out.buffer)
  view.setUint32(0, (type << 24) | size)
  view.setUint32(4, ((ms & 0xffffff) << 8) | ((ms >>> 24) & 0xff))
  let at = 11
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  view.setUint32(at, 11 + size)
  return out
}
export const flvHeader = () => new Uint8Array([70, 76, 86, 1, 5, 0, 0, 0, 9, 0, 0, 0, 0])
export const videoConfig = (ms, description) => tag(9, ms, [[0x17, 0, 0, 0, 0], description])
export const videoTag = (ms, key, data) => tag(9, ms, [[key ? 0x17 : 0x27, 1, 0, 0, 0], data])
export const audioConfig = (ms, description) => tag(8, ms, [[0xaf, 0], description])
export const audioTag = (ms, data) => tag(8, ms, [[0xaf, 1], data])
export function join(parts) {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
