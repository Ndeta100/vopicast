// Feed a running H.264/AAC publisher from successive producers without reopening
// the network connection. A replacement producer always starts with a new FLV header.
const { spawn } = require('node:child_process')
const { Transform } = require('node:stream')

// Some FLV relays keep the first decoder configuration for the whole connection.
// Repeat each producer's SPS and PPS in its first IDR as well.
function parameterSets(tag) {
  if (tag.length < 27 || (tag[20] & 3) !== 3) return null
  let at = 21
  const parts = []
  for (const mask of [31, 255]) {
    const count = tag[at++] & mask
    for (let i = 0; i < count; i++) {
      if (at + 2 > tag.length - 4) return null
      const length = tag.readUInt16BE(at)
      if (at + 2 + length > tag.length - 4) return null
      parts.push(Buffer.from([0, 0]), tag.subarray(at, at + length + 2))
      at += length + 2
    }
  }
  return Buffer.concat(parts)
}

class Timeline extends Transform {
  constructor() {
    super()
    this.latest = -1
    this.switchSource()
  }
  switchSource() {
    this.parameters = null
    this.header = true
    this.offset = this.latest < 0 ? 0 : this.latest + 34
    this.partial = Buffer.alloc(0)
  }
  _transform(chunk, _, done) {
    const data = this.partial.length ? Buffer.concat([this.partial, chunk]) : chunk
    let at = 0
    if (this.header && data.length >= 13) {
      if (data.toString('ascii', 0, 3) !== 'FLV' || data.readUInt32BE(5) !== 9)
        return done(Error('Invalid FLV header'))
      if (!this.offset) this.push(data.subarray(0, 13))
      this.header = false
      at = 13
    }
    while (!this.header && at + 11 <= data.length) {
      const length = data.readUIntBE(at + 1, 3) + 15
      if (length > 8 * 1024 * 1024) return done(Error('Oversized tag'))
      if (at + length > data.length) break
      const tag = data.subarray(at, at + length)
      at += length
      if (tag.readUInt32BE(length - 4) !== length - 4) return done(Error('Invalid FLV tag'))
      if (tag[0] !== 8 && tag[0] !== 9) continue
      if (tag[0] === 9 && tag[12] === 2) continue
      const time = tag.readUIntBE(4, 3) + tag[7] * 0x1000000 + this.offset
      this.latest = Math.max(this.latest, time)
      tag.writeUIntBE(time & 0xffffff, 4, 3)
      tag[7] = time >>> 24
      if (this.offset && tag[0] === 9 && tag[12] === 0) this.parameters = parameterSets(tag)
      if (this.parameters && tag[0] === 9 && tag[11] === 0x17 && tag[12] === 1) {
        const updated = Buffer.concat([tag.subarray(0, 16), this.parameters, tag.subarray(16)])
        updated.writeUIntBE(updated.length - 15, 1, 3)
        updated.writeUInt32BE(updated.length - 4, updated.length - 4)
        this.parameters = null
        this.push(updated)
      } else this.push(tag)
    }
    this.partial = data.subarray(at)
    done()
  }
}

function standby(timeline, width, fps, lost) {
  const size = { 720: '720x1280', 1080: '1080x1920', 1280: '1280x720', 1920: '1920x1080' }[width]
  if (!size || ![30, 60].includes(fps)) throw Error('Unsupported picture')
  timeline.switchSource()
  // Synthetic slate and silence only. No handle to a camera, microphone, desktop or destination.
  const child = spawn(
    require('ffmpeg-static'),
    [
      '-nostdin',
      '-v',
      'error',
      '-re',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x101827:s=' +
        size +
        ':r=' +
        fps +
        ',drawbox=x=iw*0.4:y=ih*0.49:w=iw*0.2:h=ih*0.02:color=0x8eeaff:t=fill',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
      '-t',
      '60',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-threads',
      '2',
      '-tune',
      'zerolatency',
      '-g',
      String(fps * 2),
      '-c:a',
      'aac',
      '-flvflags',
      'no_duration_filesize',
      '-f',
      'flv',
      'pipe:1',
    ],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
  )
  let stopped = false
  child.once('error', () => {})
  child.once('close', () => {
    if (!stopped) lost()
  })
  child.stdout.pipe(timeline, { end: false })
  return () => {
    stopped = true
    child.stdout.unpipe(timeline)
    child.kill()
    timeline.switchSource()
  }
}
module.exports = { Timeline, standby }
