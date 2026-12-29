// Minimal Matroska writer for one H.264 picture and several AAC tracks. FLV has room for only one
// sound, and a recording may keep the microphone, the game and the music apart for editing.
const bytes = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
const text = (value) => new TextEncoder().encode(value)
export function uint(value) {
  const out = []
  do {
    out.unshift(value % 256)
    value = Math.floor(value / 256)
  } while (value)
  return new Uint8Array(out)
}
const float = (value) => {
  const out = new DataView(new ArrayBuffer(8))
  out.setFloat64(0, value)
  return new Uint8Array(out.buffer)
}
// Lengths always take eight bytes, which keeps this short. All ones means "until it ends".
function size(length) {
  const out = new DataView(new ArrayBuffer(8))
  out.setUint32(0, 0x01000000 + Math.floor(length / 2 ** 32))
  out.setUint32(4, length >>> 0)
  return new Uint8Array(out.buffer)
}
const OPEN = new Uint8Array([1, 255, 255, 255, 255, 255, 255, 255])
const element = (id, ...content) => {
  const body = bytes(...content)
  return bytes(uint(id), size(body.length), body)
}

export const AAC = new Uint8Array([0x11, 0x90]) // 48 kHz, stereo

export function mkvHeader({ width, height, avcC, names }) {
  const video = element(
    0xae,
    element(0xd7, uint(1)),
    element(0x73c5, uint(1)),
    element(0x83, uint(1)),
    element(0x9c, uint(0)),
    element(0x86, text('V_MPEG4/ISO/AVC')),
    element(0x63a2, avcC),
    element(0xe0, element(0xb0, uint(width)), element(0xba, uint(height))),
  )
  const sounds = names.map((name, i) =>
    element(
      0xae,
      element(0xd7, uint(i + 2)),
      element(0x73c5, uint(i + 2)),
      element(0x83, uint(2)),
      element(0x9c, uint(0)),
      element(0x88, uint(i ? 0 : 1)),
      element(0x536e, text(name)),
      element(0x86, text('A_AAC')),
      element(0x63a2, AAC),
      element(0xe1, element(0xb5, float(48000)), element(0x9f, uint(2))),
    ),
  )
  return bytes(
    element(
      0x1a45dfa3,
      element(0x4286, uint(1)),
      element(0x42f7, uint(1)),
      element(0x42f2, uint(4)),
      element(0x42f3, uint(8)),
      element(0x4282, text('matroska')),
      element(0x4287, uint(4)),
      element(0x4285, uint(2)),
    ),
    uint(0x18538067),
    OPEN,
    element(
      0x1549a966,
      element(0x2ad7b1, uint(1000000)),
      element(0x4d80, text('Vopicast')),
      element(0x5741, text('Vopicast')),
    ),
    element(0x1654ae6b, video, ...sounds),
  )
}
// Times inside a cluster are 16-bit, so a new one starts at every key frame and well before that ends.
export function createClusters() {
  let from = null
  return (ms, track, key, data) => {
    const parts = []
    if (from === null || (track === 1 && key) || ms - from > 20000 || ms - from < -20000) {
      from = Math.max(0, ms)
      parts.push(uint(0x1f43b675), OPEN, element(0xe7, uint(from)))
    }
    const at = ms - from
    const head = new Uint8Array([0x80 | track, (at >> 8) & 255, at & 255, key ? 0x80 : 0])
    parts.push(element(0xa3, head, data))
    return bytes(...parts)
  }
}
// The settings of the encoder can change while it runs, for instance to a lower bitrate. Matroska
// describes them once, so changed ones travel in front of the next key frame.
export function parametersOf(avcC) {
  const parts = []
  let at = 5
  for (const mask of [31, 255]) {
    const count = avcC[at++] & mask
    for (let i = 0; i < count; i++) {
      const length = (avcC[at] << 8) | avcC[at + 1]
      parts.push(new Uint8Array([0, 0]), avcC.subarray(at, at + 2 + length))
      at += 2 + length
    }
  }
  return bytes(...parts)
}
export const joined = bytes
