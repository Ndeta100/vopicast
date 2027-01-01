import { useEffect, useRef, useState } from 'react'
import { openMic } from '../media/microphone.mjs'
import { describeMic, pluggedIn, realMics } from '../media/microphones.mjs'
import { applyLens } from '../media/lens.mjs'
import {
  cameraFailure,
  cameraName,
  camerasIn,
  micFailure,
  openCamera,
  pcSound,
  realDevice,
  within,
} from '../media/devices.mjs'
import { watchPulse } from '../media/health.mjs'
import { watchForBlack } from '../media/black.mjs'
import { watchEdges } from '../media/edges.mjs'
import { nextTry, watchForTears } from '../media/torn.mjs'
import { followScreen } from '../media/converted.mjs'
import { programSound } from '../media/program-sound.mjs'
import { findLayout, sourcesOf } from '../media/layouts.mjs'
import { adapts, cropped, fills, isWide, sceneAfterLoss } from '../media/scene.mjs'
import { labels } from './options.mjs'

// Wireless headsets drop out for a moment. Wait this long for the same one to come back.
const RETURN_MS = 60000

const stopTracks = (stream) => stream?.getTracks().forEach((track) => track.stop())
export function closeSource(item) {
  if (!item) return
  item.gone = true
  item.unwatch?.()
  item.helper?.stop()
  stopTracks(item.srcObject)
  silence(item)
}
function silence(item) {
  item.program?.stop()
  item.program = null
  stopTracks(item.sound)
  item.sound = null
}

// Camera, microphone and screen: turning them on and off, replacing them and noticing when they fail.
export function useSources({
  options,
  update,
  fps,
  desktop,
  audio,
  mixer,
  say,
  scene,
  setScene,
  fit,
  busy,
  onGame,
}) {
  const media = useRef({})
  // Without its sound a game stream feels broken, so games share it unless the person says no.
  const wantSound = useRef(false)
  wantSound.current = options.pcSound ?? options.kind === 'game'
  const lostMic = useRef(null)
  const lostCamera = useRef(null)
  const latest = useRef(null)
  // Whether the chosen source is a whole screen, known before it opens.
  const sharing = useRef(true)
  const [active, setActive] = useState({})
  const [pending, setPending] = useState('')
  const [devices, setDevices] = useState([])
  const [gameOpen, setGameOpen] = useState(false)
  const [items, setItems] = useState(null)
  const [sourceName, setSourceName] = useState('')
  // For sound of only the game: waiting until one opens, on, or failed.
  // Counts how often more or less of the screen's edges came into view.
  const [edges, setEdges] = useState(0)
  const [soundState, setSoundState] = useState('')

  const refresh = () =>
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((list) => {
        setDevices(list)
        return true
      })
      .catch(() => false)
  useEffect(() => {
    refresh()
    navigator.mediaDevices?.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', refresh)
  }, [])
  useEffect(() => {
    const { screen } = media.current
    desktop?.followFps?.(fps)
    if (screen && !screen.converted)
      screen.srcObject
        .getVideoTracks()[0]
        .applyConstraints({ frameRate: { ideal: fps, max: fps } })
        .catch(() => say('Share the screen again to apply the new frame rate.'))
  }, [fps])

  // Works while sharing too, so nobody has to stop their stream to let viewers hear the game.
  async function setSound(value) {
    wantSound.current = value
    update({ pcSound: value })
    const item = media.current.screen
    if (!item) return
    silence(item)
    if (value && !(await hearProgram(item))) {
      try {
        if (!(await desktop?.again())) return say('Share the screen again to add its sound.')
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: pcSound })
        stopTracks({ getTracks: () => stream.getVideoTracks() })
        if (media.current.screen !== item || !wantSound.current) return stopTracks(stream)
        item.sound = new MediaStream(stream.getAudioTracks())
      } catch {
        say('Could not add sound. Share the screen again.')
      }
    }
    hearScreen(item, audio())
  }
  // Only the shared app, or on a whole screen only the game that is running.
  const wantsProgram = (whole) =>
    latest.current.options.onlyApp &&
    !!desktop?.soundStart &&
    (!whole || latest.current.options.kind === 'game')
  async function hearProgram(item) {
    setSoundState('')
    if (!item.helper || !wantsProgram(item.whole)) return false
    const program = await programSound(desktop, audio().ctx, setSoundState).catch(() => null)
    if (!program) return false
    // Stopped or replaced while this was starting.
    if (item.gone || !wantSound.current) {
      program.stop()
      return true
    }
    item.program = program
    item.sound = program.stream
    return true
  }
  function chooseSound(onlyApp) {
    update({ onlyApp })
    latest.current.options = { ...latest.current.options, onlyApp }
    if (media.current.screen && wantSound.current) return setSound(true)
  }
  function hearScreen(item, mix) {
    const [track] = item.sound?.getAudioTracks() ?? []
    mix.attach('screen', item.sound, 0)
    setActive((prev) => ({ ...prev, sound: !!track && (item.program ? 'app' : 'all') }))
    if (!track) return
    track.onended = () => {
      if (media.current.screen !== item || item.sound?.getAudioTracks()[0] !== track) return
      mix.attach('screen')
      setActive((prev) => ({ ...prev, sound: false }))
      say('Game sound stopped. Turn it on again in Sources.')
    }
  }

  function disable(id) {
    closeSource(media.current[id])
    if (id === 'screen') setGameOpen(false)
    delete media.current[id]
    mixer.current?.attach(id)
    setActive((prev) => ({ ...prev, [id]: false, ...(id === 'screen' ? { sound: false } : {}) }))
    const remaining = media.current.screen || media.current.camera
    const running = busy()
    setScene((now) => {
      const layout = findLayout(latest.current.options, now)
      if (!layout) return sceneAfterLoss(id, now, remaining, running)
      // An own scene stays while any of its sources, or only its words, can be seen.
      const needs = sourcesOf(layout)
      const left = !needs.length || needs.some((source) => media.current[source])
      return sceneAfterLoss(id, now, left, running)
    })
  }

  // Ask for one device and wait until it really delivers a picture.
  async function capture(id, deviceId, calm) {
    const video = {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: fps, max: fps },
    }
    const item = document.createElement('video')
    item.calm = calm
    if (id === 'mic')
      item.helper = await openMic(
        audio().ctx,
        deviceId ? { ...options, micId: deviceId } : options,
        desktop,
      )
    const stream =
      id === 'mic'
        ? item.helper.stream
        : id === 'screen'
          ? await navigator.mediaDevices.getDisplayMedia({
              video,
              audio: wantSound.current && !wantsProgram(sharing.current) && pcSound,
            })
          : await openCamera({
              ...latest.current.options,
              ...calm,
              ...(deviceId ? { cameraId: deviceId } : {}),
            })
    try {
      if (id === 'screen') stream.getVideoTracks()[0].contentHint = 'motion'
      item.muted = true
      item.playsInline = true
      item.srcObject = stream
      if (id !== 'mic') await (id === 'camera' ? within(8000, item.play()) : item.play())
      if (!stream.active) throw Error('Source closed')
      if (id === 'screen') await prepareScreen(item, stream)
      if (id === 'camera') {
        const [track] = stream.getVideoTracks()
        // Never holds up the picture. Some cameras take a second to answer.
        applyLens(track, options.lenses[track.getSettings().deviceId])
      }
      return item
    } catch (error) {
      stopTracks(stream)
      item.helper?.stop()
      throw error
    }
  }

  async function prepareScreen(item, stream) {
    const [track] = stream.getVideoTracks()
    item.whole = track.getSettings().displaySurface === 'monitor'
    item.label = track.label
    item.sound = new MediaStream(stream.getAudioTracks())
    item.srcObject = new MediaStream([track])
    await item.play()
    const current = () => media.current.screen === item
    item.helper = await followScreen(desktop, fps, {
      // On an HDR screen the converted picture takes over from the ordinary one.
      async onTrack(better) {
        item.converted = true
        item.srcObject = new MediaStream([better])
        track.stop()
        await item.play().catch(() => {})
      },
      onClosed: () => item.lost?.(),
      onGame(state) {
        if (!current()) return
        // The window of the game is gone. Its last picture stays until it is clear whether the game
        // closed or only changed its window, so viewers do not see the desktop behind it.
        clearTimeout(item.held)
        // After a closed game, the break scene gets a moment to appear first.
        const wait = { open: 0, closed: 500 }[state] ?? 4000
        if (state !== 'away' || latest.current.options.gameGuard)
          item.held = setTimeout(() => item.play().catch(() => {}), wait)
        if (state === 'away') return latest.current.options.gameGuard && item.pause()
        const open = state === 'open'
        setGameOpen(open)
        latest.current.onGame(open)
      },
    })
    if (!wantSound.current || item.sound.getAudioTracks().length) return
    if (await hearProgram(item)) return
    // This PC cannot tell programs apart, so take everything as before.
    if (desktop && (await desktop.again())) {
      const all = await navigator.mediaDevices
        .getDisplayMedia({ video: true, audio: pcSound })
        .catch(() => null)
      all?.getVideoTracks().forEach((track) => track.stop())
      if (all) item.sound = new MediaStream(all.getAudioTracks())
    }
  }

  function watch(id, item, mix) {
    const stream = item.srcObject
    const current = () => media.current[id] === item
    const track = id === 'mic' ? stream.getAudioTracks()[0] : stream.getVideoTracks()[0]
    track.onended = item.lost = () => {
      if (!current()) return
      const before = latest.current.scene
      disable(id)
      const { deviceId } = id === 'camera' ? track.getSettings() : {}
      if (deviceId && busy()) {
        lostCamera.current = { deviceId, scene: before, until: Date.now() + RETURN_MS }
        setTimeout(awaitCamera, 1000, lostCamera.current)
        return say('Camera disconnected. It turns back on if it returns within a minute.')
      }
      if (id === 'mic' && busy() && item.deviceId && !options.nativeMic) {
        lostMic.current = { deviceId: item.deviceId, until: Date.now() + RETURN_MS }
        setTimeout(awaitMic, 1000, lostMic.current)
        say('Mic disconnected. It turns back on if it returns within a minute.')
      } else say(labels[id] + ' disconnected. Turn it on again in Sources.')
    }
    if (id === 'camera') {
      const stops = [
        watchForTears(item, (steady) => current() && calmDown(item, steady)),
        watchForBlack(item, () => {
          if (current()) say('Your camera only sees black. Open its cover, or turn on a light.')
        }),
        watchPulse(item, (word) => current() && unwell(item, word)),
      ]
      item.unwatch = () => stops.forEach((stop) => stop())
    }
    if (id !== 'screen') return
    let told = false
    const unblack = watchForBlack(item, () => {
      if (!current()) return
      if (item.whole)
        say('Your screen looks black to viewers. Set the game to borderless window mode.')
      else
        say('This window looks black to viewers. Some games do that in full screen.', {
          label: 'Share whole screen',
          run: () => latest.current.shareDisplay(),
        })
    })
    const unedge = watchEdges(item, {
      wanted: () => current() && adapts(latest.current.options, item),
      changed(need) {
        if (!current()) return
        setEdges((n) => n + 1)
        if (told || !need) return
        told = true
        say('Your game shows something at the edge, so viewers now see more of your screen.', {
          label: 'Keep it filled',
          run: () => update({ screenSides: 0 }),
        })
      },
    })
    item.unwatch = () => {
      unblack()
      unedge()
    }
    hearScreen(item, mix)
  }

  // Stands still: starting it again helps most of the time, but only once, or it would never end.
  async function unwell(item, word) {
    const { deviceId } = item.srcObject.getVideoTracks()[0].getSettings()
    if (word === 'slow') {
      if (toldOf.current.has('slow' + deviceId)) return
      toldOf.current.add('slow' + deviceId)
      return say(
        'Your camera sends few pictures a second. More light helps, or switch off automatic exposure under Camera, Lens.',
      )
    }
    desktop?.problem?.('The camera stopped sending pictures')
    if (!item.calm?.again) {
      const calm = { ...item.calm, again: true }
      if (await latest.current.toggle('camera', { replace: true, calm, deviceId }))
        return say('Your camera stood still, so it was started again.')
      if (media.current.camera === item) disable('camera')
    }
    say('Your camera stands still. Unplug it and plug it in again.')
  }

  // The same camera comes back by itself while live or recording. Never another one.
  async function awaitCamera(lost) {
    if (lostCamera.current !== lost) return
    const found = await navigator.mediaDevices.enumerateDevices().catch(() => [])
    if (lostCamera.current !== lost) return
    if (Date.now() > lost.until || !latest.current.busy()) return (lostCamera.current = null)
    const { deviceId, scene: before } = lost
    if (
      found.some((d) => d.deviceId === deviceId) &&
      (await latest.current.toggle('camera', { deviceId, returning: true }))
    ) {
      lostCamera.current = null
      return say(
        'Your camera is back.',
        latest.current.scene === before
          ? null
          : { label: 'Show the scene from before', run: () => setScene(before) },
      )
    }
    setTimeout(awaitCamera, 1000, lost)
  }

  // Another camera takes over without a gap: the old one stays until the new one has a picture.
  async function chooseCamera(deviceId) {
    if (await latest.current.toggle('camera', { replace: true, deviceId }))
      update({ cameraId: deviceId })
  }
  // The same for a microphone. Only ever after a click: another one could be in another room.
  async function useMic(deviceId) {
    if (await latest.current.toggle('mic', { replace: true, deviceId: deviceId || 'default' }))
      update({ micId: deviceId })
  }
  // From a list. While the microphone is off, only the choice is remembered.
  const chooseMic = (deviceId) =>
    media.current.mic ? useMic(deviceId) : update({ micId: deviceId })
  const inUse = active.mic ? media.current.mic : null
  const mic = inUse ? describeMic(inUse, devices) : null
  const micsBefore = useRef(null)
  useEffect(() => {
    if (!devices.length) return
    const added = pluggedIn(micsBefore.current, devices, inUse?.deviceId)
    micsBefore.current = realMics(devices).map(({ deviceId }) => deviceId)
    if (added && mic)
      say(`${added.name} is connected. Viewers still hear ${mic.name}.`, {
        label: 'Use the new one',
        run: () => useMic(added.deviceId),
      })
  }, [devices])
  function cameraTrouble(error, deviceId) {
    const { text, fix } = cameraFailure(error, deviceId || options.cameraId)
    const [other] = camerasIn(devices).filter((d) => d.deviceId !== options.cameraId)
    const again = () => latest.current.toggle('camera')
    const buttons = {
      privacy: desktop && {
        label: 'Open Windows settings',
        run: () => desktop.platformPage('camera-privacy'),
      },
      again: { label: 'Try again', run: again },
      other: other && {
        label: 'Use ' + cameraName(other),
        async run() {
          if (await latest.current.toggle('camera', { deviceId: other.deviceId }))
            update({ cameraId: other.deviceId })
        },
      },
    }
    say(text, buttons[fix] || null)
  }

  // A camera whose pictures arrive unfinished is asked for smaller ones, once.
  const toldOf = useRef(new Set())
  async function calmDown(item, steady) {
    const [track] = item.srcObject.getVideoTracks()
    const fps = Math.round(track.getSettings().frameRate)
    const size = `${item.videoWidth} × ${item.videoHeight} at ${fps} fps`
    desktop?.problem?.(`The camera sends unfinished pictures at ${size}`)
    if (steady) {
      const { deviceId } = track.getSettings()
      if (toldOf.current.has(deviceId)) return
      toldOf.current.add(deviceId)
      return say(
        'Your camera sends stripes at the bottom, so Vopicast cuts them off. Resetting it in its own app may repair it.',
      )
    }
    const hint = 'Another USB port, without a hub, can help.'
    const cut = 'Your camera sends broken pictures. The broken part is cut off. ' + hint
    if (item.calm?.last) return
    const { cameraHeight, cameraFps } = latest.current.options
    // The same camera again. Without its name, one that was plugged in later could take its place.
    const { deviceId } = track.getSettings()
    const calm = nextTry({ height: item.videoHeight, fps, first: item.calm?.first })
    if (!calm) return say(cut)
    if (!calm.last) calm.first = { cameraHeight, cameraFps }
    if (!(await latest.current.toggle('camera', { replace: true, calm, deviceId }))) {
      if (media.current.camera === item) disable('camera')
      return say('Your camera stopped. Turn it on again in Sources.')
    }
    say(
      calm.last
        ? cut
        : `Your camera sent broken pictures at ${size}, so it now uses ${calm.cameraHeight}p. ${hint}`,
    )
  }

  // Only the exact microphone that dropped out comes back, and only while live or recording.
  // Switching to another one could put a microphone on air that nobody chose.
  async function awaitMic(lost) {
    if (lostMic.current !== lost) return
    if (latest.current.options.nativeMic) {
      lostMic.current = null
      return
    }
    if (Date.now() > lost.until || !latest.current.busy()) {
      lostMic.current = null
      return
    }
    const found = await navigator.mediaDevices.enumerateDevices().catch(() => [])
    if (lostMic.current !== lost) return
    if (found.some((d) => d.kind === 'audioinput' && d.deviceId === lost.deviceId)) {
      if (await latest.current.toggle('mic', { deviceId: lost.deviceId, returning: true })) {
        say('Mic is connected again.')
        return
      }
    }
    // A headset is often listed a moment before it can be opened.
    setTimeout(awaitMic, 1000, lost)
  }

  // One click from a black game to a picture that works. With several screens, the person picks.
  async function shareDisplay() {
    if (!desktop) return toggle('screen', { replace: true })
    const found = await desktop.list().catch(() => [])
    const displays = found.filter((source) => source.display)
    if (displays.length !== 1) return openPicker()
    sharing.current = true
    desktop.choose(displays[0].index)
    return toggle('screen', { replace: true, chosen: true })
  }

  async function openPicker(nextScene) {
    setPending('screen')
    try {
      setItems({ sources: await desktop.list(), nextScene })
    } catch {
      say('Could not list screens. Try again.')
    } finally {
      setPending('')
    }
  }

  // Resolves to true once the source is on.
  async function toggle(
    id,
    { replace = false, chosen = false, nextScene = null, deviceId, returning = false, calm } = {},
  ) {
    const lost = lostMic.current
    if (id === 'mic' && !returning) lostMic.current = null
    if (id === 'camera' && !returning) lostCamera.current = null
    if (!returning) say('')
    const previous = media.current[id]
    if (previous && !replace) return disable(id)
    if (desktop && id === 'screen' && !chosen) return openPicker(nextScene)
    setPending(id)
    let item
    try {
      const mix = audio()
      // A camera only changes its size once nobody uses it.
      if (calm) stopTracks(previous?.srcObject)
      item = await capture(id, deviceId, calm)
      const stream = item.srcObject
      if (returning && (lostMic.current !== lost || !latest.current.busy())) {
        closeSource(item)
        return
      }
      if (id === 'mic') {
        lostMic.current = null
        const known = await navigator.mediaDevices.enumerateDevices().catch(() => [])
        if (!stream.active) throw new DOMException('Mic stopped', 'AbortError')
        item.deviceId = item.helper.raw
          ? realDevice(item.helper.raw.getAudioTracks()[0].getSettings(), known)
          : deviceId || options.micId
        item.label =
          item.helper.raw?.getAudioTracks()[0].label ||
          known.find((d) => d.kind === 'audioinput' && d.deviceId === 'default')?.label
      }
      if (id === 'mic') mix.attach(id, stream, 0)
      if (previous) {
        closeSource(previous)
        previous.srcObject = null
      }
      if (id === 'screen') setGameOpen(false)
      media.current[id] = item
      watch(id, item, mix)
      if (id === 'screen') setSourceName(item.label || 'Display')
      if (nextScene) setScene(nextScene)
      else if (!calm && !busy() && scene === 'intro' && id !== 'mic')
        setScene(id === 'camera' && options.kind === 'talk' ? 'camera' : 'mix')
      setActive((prev) => ({
        ...prev,
        [id]: true,
        ...(id === 'camera' ? { resolution: item.videoWidth + ' × ' + item.videoHeight } : {}),
      }))
      refresh()
      if (id === 'screen' && !isWide(item) && options.fill === null && cropped(options, item))
        say('Your screen is a little taller than a stream, so its top and bottom edges are cut.', {
          label: 'Show whole screen',
          run: () => fit(false),
        })
      if (id === 'screen' && isWide(item)) {
        if (!fills(options, item))
          say('Your screen is wider than a stream, so viewers see it small.', {
            label: 'Fill the picture',
            run: () => fit(true),
          })
        else if (options.fill === null)
          say(
            'Your screen is wider than a stream, so viewers do not see its left and right edges.',
            {
              label: 'Show whole screen',
              run: () => fit(false),
            },
          )
      }
      return true
    } catch (error) {
      if (item && media.current[id] !== item) closeSource(item)
      if (returning) return
      if (id === 'camera' && !previous) cameraTrouble(error, deviceId)
      else if (id === 'camera')
        say(cameraFailure(error, true).text + ' The camera from before stays on.')
      else if (id === 'mic') {
        const gone = ['NotFoundError', 'OverconstrainedError'].includes(error.name)
        say(
          micFailure(error, deviceId || options.micId, options.nativeMic),
          gone && !previous && options.micId && realMics(devices).length
            ? { label: 'Use the Windows default', run: () => useMic('') }
            : null,
        )
      } else if (['NotAllowedError', 'AbortError'].includes(error.name))
        say(previous ? 'Current source unchanged.' : 'Capture canceled or permission denied.')
      else say(labels[id] + ' unavailable. Check permissions or choose another device.')
    } finally {
      setPending('')
    }
  }

  function pick(index) {
    const nextScene = items?.nextScene
    sharing.current = !!items?.sources.find((item) => item.index === index)?.display
    setItems(null)
    if (index >= 0) toggle('screen', { replace: true, chosen: true, nextScene })
  }

  latest.current = { options, busy, toggle, shareDisplay, onGame, scene }

  return {
    media,
    active,
    pending,
    devices,
    refresh,
    sound: active.screen ? !!active.sound : wantSound.current,
    setSound,
    chooseSound,
    soundState: active.sound === 'app' ? soundState : '',
    edges,
    canHearApp: !!desktop?.soundStart,
    gameOpen,
    sourceName,
    choices: items?.sources,
    toggle,
    chooseCamera,
    mic,
    useMic,
    chooseMic,
    pick,
  }
}
