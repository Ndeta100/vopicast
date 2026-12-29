import { audioConfig, audioTag, flvHeader, videoConfig, videoTag } from './flv.mjs'

// Remembers the last seconds of finished video and sound in memory. Nothing touches the disk until
// someone saves a clip, and nothing is encoded twice.
export function createClipBuffer({ seconds, kbps, fail }) {
  let packets = [],
    avcC = null,
    aac = null,
    newest = 0
  const starts = () => packets.findLastIndex(({ key, ms }) => key && ms <= newest - seconds * 1000)
  return {
    clip: true,
    kbps,
    fail,
    video(packet, session) {
      // A clip has one description of its video, so a change of encoder settings starts it again.
      if (session.avcC !== avcC) {
        avcC = session.avcC
        packets = []
      }
      if (!packets.length && !packet.key) return
      packets.push(packet)
      newest = packet.ms
      const from = packet.key ? starts() : 0
      if (from > 0) packets = packets.slice(from)
    },
    audio({ ms, data }, session) {
      aac = session.aac
      if (packets.length) packets.push({ ms, data, sound: true })
    },
    // How much a clip would hold right now.
    get length() {
      return packets.length ? (newest - packets[0].ms) / 1000 : 0
    },
    // The moment itself, as pieces of an FLV file. Later pictures do not change it.
    take() {
      const all = packets.slice(Math.max(0, starts()))
      if (!all.length || newest - all[0].ms < 1000) return null
      const base = all[0].ms
      const parts = [flvHeader(), videoConfig(0, avcC)]
      if (aac) parts.push(audioConfig(0, aac))
      for (const { ms, key, data, sound } of all)
        if (ms >= base)
          parts.push(sound ? audioTag(ms - base, data) : videoTag(ms - base, key, data))
      return { seconds: (newest - base) / 1000, parts }
    },
  }
}

// Messages of a size that never holds up the window.
export function* chunks(parts, size = 4e6) {
  let group = [],
    total = 0
  for (const part of parts) {
    group.push(part)
    total += part.length
    if (total < size) continue
    yield group
    group = []
    total = 0
  }
  if (group.length) yield group
}
