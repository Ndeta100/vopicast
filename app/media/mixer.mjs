import { bandsOf, broadband, createEchoGuard, EDGES, STEP } from './echo.mjs'

export function createMixer() {
  const ctx = new AudioContext({ sampleRate: 48000 })
  const destination = ctx.createMediaStreamDestination()
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -5
  limiter.knee.value = 4
  limiter.ratio.value = 12
  limiter.attack.value = 0.003
  limiter.release.value = 0.2
  limiter.connect(destination)
  const sent = ctx.createAnalyser()
  sent.fftSize = 2048
  limiter.connect(sent)
  sent.smoothingTimeConstant = 0
  const spectrum = new Float32Array(sent.frequencyBinCount)
  // How loud the whole stream is to an ear, as platforms measure it (ITU-R BS.1770), left and right.
  const shelf = ctx.createBiquadFilter()
  shelf.type = 'highshelf'
  shelf.frequency.value = 1500
  shelf.gain.value = 4
  // One channel is heard on both sides, so it counts twice.
  shelf.channelCount = 2
  shelf.channelCountMode = 'explicit'
  const rumble = ctx.createBiquadFilter()
  rumble.type = 'highpass'
  rumble.frequency.value = 38
  rumble.Q.value = -6
  const sides = ctx.createChannelSplitter(2)
  limiter.connect(shelf).connect(rumble).connect(sides)
  const ears = [0, 1].map((side) => {
    const ear = ctx.createAnalyser()
    ear.fftSize = 32768
    sides.connect(ear, side)
    return ear
  })
  const heard = new Float32Array(32768)
  const channels = {}
  const music = ctx.createGain()
  music.connect(limiter)
  // Each kind of sound on its own, after its volume, for recordings that keep them apart.
  const stems = new Map()
  // Silence that never stops, so a track without any sound still has the full length.
  const still = ctx.createConstantSource()
  still.offset.value = 0
  still.start()
  function stem(name) {
    if (!stems.has(name)) {
      stems.set(name, ctx.createMediaStreamDestination())
      still.connect(stems.get(name))
    }
    return stems.get(name)
  }
  for (const name of ['Microphone', 'Game and PC sound', 'Music']) stem(name)
  music.connect(stem('Game and PC sound'))
  let timer,
    guard,
    ducked = false,
    holdUntil = 0
  function attach(id, stream, level) {
    channels[id]?.nodes.forEach((node) => node.disconnect())
    delete channels[id]
    if (!stream?.getAudioTracks().length) return
    const source = ctx.createMediaStreamSource(stream)
    const gain = ctx.createGain(),
      meter = ctx.createAnalyser()
    gain.gain.value = level / 100
    meter.fftSize = 2048
    meter.smoothingTimeConstant = 0
    const nodes = [source, gain, meter]
    if (id === 'mic') {
      const lowCut = ctx.createBiquadFilter()
      lowCut.type = 'highpass'
      lowCut.frequency.value = 80
      const speech = ctx.createDynamicsCompressor()
      speech.threshold.value = -18
      speech.knee.value = 10
      speech.ratio.value = 2.5
      speech.attack.value = 0.009
      speech.release.value = 0.16
      // The microphone itself, before anything here changes it, to notice crackling.
      const raw = ctx.createAnalyser()
      raw.fftSize = 32768
      source.connect(raw)
      nodes.push(lowCut, speech, raw)
      channels[id] = { lowCut, speech, raw, whole: new Float32Array(raw.fftSize) }
    }
    source
      .connect(gain)
      .connect(meter)
      .connect(id === 'screen' ? music : limiter)
    if (id === 'mic') meter.connect(stem('Microphone'))
    channels[id] = {
      ...channels[id],
      source,
      gain,
      meter,
      nodes,
      samples: new Float32Array(meter.fftSize),
    }
  }
  function peak(id) {
    const ch = channels[id]
    if (!ch) return 0
    ch.meter.getFloatTimeDomainData(ch.samples)
    let top = 0
    for (const value of ch.samples) top = Math.max(top, Math.abs(value))
    return top
  }
  function bands(meter, spectrum) {
    meter.getFloatFrequencyData(spectrum)
    return bandsOf(spectrum, ctx.sampleRate)
  }
  // While live, notice when the microphone hears the stream coming back.
  function watchEcho(onEcho) {
    clearInterval(guard)
    if (!onEcho) return
    const hear = createEchoGuard()
    const silence = EDGES.slice(1).fill(0)
    guard = setInterval(() => {
      const { mic, screen } = channels
      const heard = mic ? bands(mic.meter, spectrum) : silence
      const diverse = !!mic && broadband(spectrum, ctx.sampleRate)
      const out = bands(sent, spectrum)
      if (hear(heard, out, screen && bands(screen.meter, spectrum), diverse)) onEcho()
    }, STEP)
  }
  function duck(enabled) {
    if (ducked === enabled) return
    ducked = enabled
    for (const { gain } of [music, song?.duck].filter(Boolean))
      gain.setTargetAtTime(enabled ? 0.35 : 1, ctx.currentTime, enabled ? 0.035 : 0.22)
  }
  let wish = [true, true]
  function configure(voice = wish[0], autoDuck = wish[1]) {
    wish = [voice, autoDuck]
    const mic = channels.mic
    if (mic && mic.voice !== voice) {
      mic.voice = voice
      mic.source.disconnect()
      mic.source.connect(mic.raw)
      mic.speech.disconnect()
      mic.lowCut.disconnect()
      if (voice) mic.source.connect(mic.lowCut).connect(mic.speech).connect(mic.gain)
      else mic.source.connect(mic.gain)
    }
    clearInterval(timer)
    if (!autoDuck || !mic || !(channels.screen || song?.on)) {
      holdUntil = 0
      duck(false)
      return
    }
    timer = setInterval(() => {
      // Judge the voice itself, so the mic volume slider does not change when ducking starts.
      const level = mic.gain.gain.value
      if (level > 0.01 && peak('mic') / level > 0.032) holdUntil = ctx.currentTime + 0.36
      duck(ctx.currentTime < holdUntil)
    }, 35)
  }
  // Music has its own path, so title cards can silence the microphone and keep the song.
  // When all sound of this PC is shared, the speakers already carry it to viewers during a game.
  let song
  function playMusic(element, on, level, toStream = true) {
    if (!song) {
      if (!on) return
      song = {}
      for (const part of ['volume', 'duck', 'fade', 'stream']) song[part] = ctx.createGain()
      song.fade.gain.value = 0
      ctx.createMediaElementSource(element).connect(song.volume).connect(song.duck)
      song.duck.connect(song.fade).connect(song.stream).connect(limiter)
      song.stream.connect(stem('Music'))
      song.fade.connect(ctx.destination)
    }
    if (song.on !== on) {
      song.on = on
      configure()
    }
    song.stream.gain.setTargetAtTime(toStream ? 1 : 0, ctx.currentTime, 0.05)
    song.volume.gain.setTargetAtTime(level / 100, ctx.currentTime, 0.02)
    song.fade.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, on ? 0.2 : 0.35)
  }
  // Two soft notes for a new alert.
  function chime(toStream) {
    for (const [i, pitch] of [659.25, 987.77].entries()) {
      const note = ctx.createOscillator(),
        gain = ctx.createGain(),
        at = ctx.currentTime + i * 0.13
      note.frequency.value = pitch
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.16, at + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.75)
      note.connect(gain)
      if (toStream) gain.connect(limiter)
      gain.connect(ctx.destination)
      note.start(at)
      note.stop(at + 0.8)
    }
  }
  function close() {
    clearInterval(timer)
    clearInterval(guard)
    for (const { stream } of [destination, ...stems.values()])
      stream.getTracks().forEach((t) => t.stop())
    return ctx.close()
  }
  return {
    ctx,
    attach,
    configure,
    watchEcho,
    close,
    playMusic,
    chime,
    track: destination.stream.getAudioTracks()[0],
    stems: [...stems].map(([name, { stream }]) => ({ name, track: stream.getAudioTracks()[0] })),
    volume(id, value) {
      channels[id]?.gain.gain.setTargetAtTime(value / 100, ctx.currentTime, 0.015)
    },
    // Whether the microphone hit its limit in the last two thirds of a second.
    clips() {
      const { mic } = channels
      if (!mic) return false
      mic.raw.getFloatTimeDomainData(mic.whole)
      let top = 0
      for (const value of mic.whole) if (value > 0.985 || value < -0.985) top++
      return top > 3
    },
    // In LUFS, over the last two thirds of a second.
    loudness() {
      let power = 0
      for (const ear of ears) {
        ear.getFloatTimeDomainData(heard)
        for (const value of heard) power += value * value
      }
      return -0.691 + 10 * Math.log10(power / heard.length)
    },
    peak(id) {
      return Math.max(0, 1 + Math.log10(peak(id)) / 3)
    },
  }
}
