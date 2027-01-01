import { Standby } from '../components/Standby'
import { useCallback, useEffect, useRef, useState } from 'react'
import { renderProgram } from '../media/compositor.mjs'
import { createMixer } from '../media/mixer.mjs'
import { findLayout, fitting, sourcesOf } from '../media/layouts.mjs'
import { setups } from '../media/platforms.mjs'
import { isCard } from '../media/scene.mjs'
import { AssistantPanel } from '../components/AssistantPanel'
import { CameraPanel } from '../components/CameraPanel'
import { ChatPanel } from '../components/ChatPanel'
import { ClipsDialog, ClipsPanel } from '../components/Clips'
import { Extras } from '../components/Extras'
import { HeardNote } from '../components/HeardNote'
import { Header } from '../components/Header'
import { Mixer } from '../components/Mixer'
import { OnScreen } from '../components/OnScreen'
import { QuickStart } from '../components/QuickStart'
import { Readiness } from '../components/Readiness'
import { SceneDesigner } from '../components/SceneDesigner'
import { SceneEditor } from '../components/SceneEditor'
import { SceneShelf } from '../components/SceneShelf'
import { Settings } from '../components/Settings'
import { SidePanel } from '../components/SidePanel'
import { SourcePicker } from '../components/SourcePicker'
import { Sources } from '../components/Sources'
import { Stage } from '../components/Stage'
import { StatusBar } from '../components/StatusBar'
import { StreamReport } from '../components/StreamReport'
import { StreamDialog } from '../components/StreamDialog'
import { LiveCheck } from '../components/LiveCheck'
import { StreamDetails } from '../components/StreamDetails'
import { YoutubePanel } from '../components/YoutubePanel'
import { Toast } from '../components/Toast'
import { labels, pictureOf } from './options.mjs'
import { kinds, mainScene, sceneFor, sceneName, sceneOrder } from './scenes.mjs'
import { useAssistant } from './useAssistant'
import { useChat } from './useChat'
import { useClips } from './useClips'
import { useCloseup } from './useCloseup'
import { useEchoGuard } from './useEchoGuard'
import { useHandover } from './useHandover'
import { useExtras } from './useExtras'
import { useMusic } from './useMusic'
import { useNews } from './useNews'
import { useOptions } from './useOptions'
import { useOutputs } from './useOutputs'
import { useReport } from './useReport'
import { usePictures } from './usePictures'
import { closeSource, useSources } from './useSources'
import { useShortcuts } from './useShortcuts'
import { useTwitch } from './useTwitch'
import { useYoutube } from './useYoutube'
import { useWindowVisible, Visible } from './useVisible'

// Connects the parts of the studio. Each hook owns one job; components only show and ask.
export default function Studio() {
  const canvas = useRef(null)
  const mixer = useRef(null)
  const overlay = useRef({ logo: null, messages: [], alert: null, moving: false })
  const settings = useRef(null)
  const goLive = useRef(null)
  const design = useRef(null)
  const editor = useRef(null)
  const details = useRef(null)
  const clipList = useRef(null)
  const reportCard = useRef(null)
  const readiness = useRef(null)
  const [desktop, setDesktop] = useState(null)
  const [hold, setHold] = useState(null)
  const [options, update] = useOptions()
  const [scene, setScene] = useState('intro')
  const [muted, setMuted] = useState({})
  const [message, setMessage] = useState('')
  const [offer, setOffer] = useState(null)
  // Tells the person something, with at most one button that solves it.
  const say = useCallback((text, solution = null) => {
    setMessage(text)
    setOffer(solution)
  }, [])
  const [focus, setFocus] = useState(false)
  const [tab, setTab] = useState('controls')
  useEffect(() => setDesktop(window.studio), [])

  const visible = useWindowVisible(desktop)
  const picture = pictureOf(options)
  const { width, fps } = picture
  const { tall } = options
  const card = isCard(scene)
  const own = findLayout(options, scene)
  const order = [...sceneOrder(options.kind, tall), ...fitting(options).map(({ id }) => id)]
  const scenes = Object.fromEntries(
    [...new Set([...order, scene])].map((id) => [
      id,
      findLayout(options, id)?.name ?? sceneName(options.kind, id),
    ]),
  )
  const volume = (id) => (card || muted[id] ? 0 : options[id])
  function audio() {
    mixer.current ??= createMixer()
    mixer.current.ctx.resume()
    return mixer.current
  }

  const sourcesOn = useRef({})
  // The scene that has to appear at once, because the old one shows something private.
  const hurry = useRef('')
  const report = useReport({
    ...{ desktop, update, mixer, options, picture, muted, card, say, sourcesOn },
    // Never on top of something the person is busy with.
    show: () => document.querySelector('dialog[open]') || reportCard.current.showModal(),
  })
  const outputs = useOutputs({ canvas, audio, desktop, options, picture, scene, say, report })
  const { live, recording, phase } = outputs
  const sources = useSources({
    options,
    update,
    fps,
    desktop,
    audio,
    mixer,
    say,
    scene,
    setScene,
    fit: (fill) => update({ fill, screenSides: null }),
    busy: outputs.busy,
    // A closed game leaves the desktop on air, with whatever is open on it.
    onGame(open) {
      if (open || !live || options.kind !== 'game' || !options.gameGuard || card) return
      if (own ? !sourcesOf(own).includes('screen') : scene === 'camera') return
      hurry.current = 'break'
      setScene('break')
      audio().chime(false)
      say(`Your game closed, so viewers see “${options.pause}” instead of your desktop.`, {
        label: 'Go back',
        run: () => setScene(scene),
      })
    },
  })
  const { media, active, pending, toggle } = sources
  const reading = useCloseup({ desktop, active, media, say })
  const { closeup } = reading
  sourcesOn.current = active
  // All sound of this PC is shared, so whatever Vopicast plays aloud reaches viewers that way.
  const fromSpeakers = active.sound === 'all' && volume('screen') > 0
  const extras = useExtras({ update, overlay, say })
  const music = useMusic({ ...{ options, update, audio, mixer, scene, phase, say }, fromSpeakers })
  const pictures = usePictures({ options, update, say })
  const twitch = useTwitch({ desktop, options, update })
  const clips = useClips({
    ...{ desktop, options, picture, active, scene, outputs, audio, say },
    show: () => clipList.current.showModal(),
  })
  const youtube = useYoutube({
    desktop,
    options,
    update,
    canvas,
    media,
    active,
    scene,
    logo: extras.logo,
    outputs,
    say,
  })
  const openDetails = () => details.current.open()
  const chat = useChat({
    options,
    update,
    overlay,
    reading: tab === 'chat',
    chime: () => audio().chime(!fromSpeakers),
  })

  useEffect(() => {
    const quick = hurry.current === scene
    const program = { ...options, scene, quick, closeup, resting: !visible && !phase }
    return renderProgram(
      canvas.current,
      media.current,
      program,
      width,
      fps,
      !!phase,
      outputs.frame,
      overlay.current,
    )
  }, [options, active, scene, !!phase, chat.moving, extras.logo, pictures.version, visible])
  useHandover({
    ...{ desktop, media, options, scene, active, volume, width },
    on: outputs.streams.some(({ slot, protected: safe }) => slot === 'live' && safe),
    devices: sources.devices,
    logo: extras.logo,
    version: pictures.version + ':' + sources.edges,
  })
  // A second platform with another shape gets a picture of its own from the same sources.
  const { second } = outputs
  useEffect(() => {
    if (!second) return
    const program = {
      ...{ ...options, tall: second.tall, quick: hurry.current === scene, closeup },
      scene: sceneFor(options, scene, second.tall),
    }
    return renderProgram(
      second.canvas,
      media.current,
      program,
      second.width,
      second.fps,
      true,
      outputs.secondFrame,
      overlay.current,
    )
  }, [second, options, active, scene, chat.moving, extras.logo, pictures.version])
  // After both pictures above have used it, so the next change is an ordinary one again.
  useEffect(() => {
    hurry.current = ''
  }, [scene])
  useEffect(() => {
    mixer.current?.configure(options.voice, options.duck)
  }, [active, options.voice, options.duck])
  // People who turn voice cleanup off often play music, and loops of music look like an echo.
  useEchoGuard({ on: !!live && options.voice, audio, mixer, muted: !!muted.mic, setMuted, say })
  // Process loopback can open successfully with no playback device and deliver silence.
  // Never switch to whole-PC capture automatically, since it can include private audio.
  const checkPlayback =
    (live === 'Sending' || recording === 'Recording') &&
    sources.soundState === 'on' &&
    volume('screen') > 0 &&
    !sources.devices.some((device) => device.kind === 'audiooutput')
  useEffect(() => {
    if (!checkPlayback) return
    let quiet = 0
    const timer = setInterval(() => {
      if (mixer.current?.peak('screen') > 0.0001) quiet = 0
      else if (++quiet === 20) {
        clearInterval(timer)
        say('No game sound detected. Check that speakers or headphones are connected in Windows.')
      }
    }, 250)
    return () => clearInterval(timer)
  }, [checkPlayback])
  // Nobody notices missing game sound from inside the game, so say it early.
  const silentGame =
    live === 'Sending' && !card && ['waiting', 'failed'].includes(sources.soundState)
  useEffect(() => {
    if (!silentGame) return
    const timer = setTimeout(
      () =>
        say('Vopicast has not found your game, so viewers do not hear it.', {
          label: 'Share all sound',
          run: () => sources.chooseSound(false),
        }),
      20000,
    )
    return () => clearTimeout(timer)
  }, [silentGame])
  useEffect(() => {
    for (const id of ['screen', 'mic']) mixer.current?.volume(id, volume(id))
  }, [muted, options, scene, active])
  useEffect(() => {
    desktop?.hideSelf(!!active.screen && options.hideSelf)
  }, [desktop, active.screen, options.hideSelf])
  useEffect(() => {
    document.documentElement.dataset.appearance = options.appearance
    desktop?.theme(options.appearance === 'night')
  }, [desktop, options.appearance])
  useEffect(() => {
    if (!message || outputs.download) return
    const timer = setTimeout(() => say(''), offer ? 30000 : 9000)
    return () => clearTimeout(timer)
  }, [message, offer, outputs.download])
  useEffect(() => {
    function release() {
      outputs.stopAll()
      Object.values(media.current).forEach(closeSource)
      mixer.current?.close()
      mixer.current = null
    }
    window.addEventListener('pagehide', release)
    return () => {
      window.removeEventListener('pagehide', release)
      release()
    }
  }, [])

  // An own scene can be shown once any of its sources is on, or right away if it has none.
  const ready = (layout) => {
    const needs = sourcesOf(layout)
    return !needs.length || needs.some((source) => active[source])
  }
  const available = (id) =>
    !pending &&
    !(tall && id === 'duo') &&
    (fitting(options).some((layout) => layout.id === id && ready(layout)) ||
      isCard(id) ||
      active[id] ||
      (['mix', 'duo'].includes(id) && (active.camera || active.screen)))
  function selectScene(id) {
    // Choosing a scene without its source offers to turn that source on.
    if (['mix', 'duo'].includes(id) && !active.camera && !active.screen)
      return toggle(options.kind === 'talk' ? 'camera' : 'screen', { nextScene: id })
    if ((id === 'camera' || id === 'screen') && !active[id]) return toggle(id, { nextScene: id })
    const layout = findLayout(options, id)
    if (layout && !ready(layout)) return toggle(sourcesOf(layout)[0], { nextScene: id })
    setScene(id)
    say('')
  }
  // Used by the editor and the assistant. Returns true when the scene is on the stage right away.
  function saveScene(next) {
    const known = findLayout(options, next.id)
    const custom = known
      ? options.custom.map((item) => (item.id === next.id ? next : item))
      : [...options.custom, next]
    update({ custom })
    // Viewers only see a new scene once it is chosen.
    const show = scene === next.id || (!phase && !pending && ready(next))
    if (show) setScene(next.id)
    return show
  }
  function deleteScene(id) {
    update({ custom: options.custom.filter((item) => item.id !== id) })
    if (scene === id) setScene(active.screen || active.camera ? 'mix' : 'intro')
  }
  // The picture cannot change shape while it is being sent or saved.
  function setTall(next) {
    if (next === tall) return true
    if (phase) return false
    update({ tall: next })
    return true
  }
  useEffect(() => {
    if (scene === 'duo' ? tall : own && own.tall !== tall)
      setScene(active.screen || active.camera ? 'mix' : 'intro')
  }, [tall, scene])
  function setKind(kind) {
    update({ kind, pcSound: null })
    // Stay on the same picture. Only a scene the new list lacks is swapped for its closest match.
    if (!own && !Object.hasOwn(kinds[kind].scenes, scene)) setScene('mix')
  }
  const blocked = useShortcuts({
    order,
    desktop,
    available,
    selectScene,
    enabled: options.hotkeys,
    leaveFocus: () => setFocus(false),
    saveClip: clips.save,
    zoomToRead: reading.toggle,
    toggleMute() {
      if (!active.mic) return say('Microphone is off. Turn it on in Sources first.')
      setMuted((prev) => ({ ...prev, mic: !prev.mic }))
    },
  })
  async function quickStart(id) {
    const setup = setups[id]
    const missing = []
    const open = async (source) => {
      const nextScene = source === 'mic' ? null : mainScene(setup.options.kind)
      if (!media.current[source] && !(await toggle(source, { nextScene })))
        missing.push(labels[source])
    }
    update(setup.options)
    if (setup.screen) sources.setSound(setup.sound)
    // Browsers tie the screen prompt to this click. The desktop app asks last with its own picker.
    if (setup.screen && !desktop) await open('screen')
    for (const source of setup.sources) await open(source)
    if (setup.screen && desktop) await toggle('screen')
    if (missing.length)
      say(
        missing.join(' and ') +
          ' could not start. Check it is connected and not in use, or continue without.',
      )
  }

  const sounding = (id) =>
    !active[id] ? 'off' : muted[id === 'sound' ? 'screen' : id] ? 'muted' : 'on'
  const editCards = () => design.current.openEditor(scene, options)
  const edit = () => (own ? editor.current.open(scene) : editCards())
  const canStart = !pending && (!!active.screen || !!active.camera || card || (own && ready(own)))
  const openGoLive = () => {
    goLive.current.showModal()
    // Otherwise the first platform gets the outline and looks chosen.
    goLive.current.querySelector('[aria-pressed=true]')?.focus()
  }
  // For the assistant, after the person said yes. Presses the button in the window, so every check
  // there still counts, and says honestly whether the stream started.
  const liveNow = useRef(live)
  liveNow.current = live
  async function startStream() {
    const sheet = goLive.current
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    if (!sheet.open) openGoLive()
    await wait(100)
    const form = sheet.querySelector('form')
    if (!form) return { ok: false, note: 'Streaming works in the desktop app.' }
    if (!form.checkValidity()) {
      form.reportValidity()
      return { ok: false, note: 'The stream key is still missing. The Go live window is open.' }
    }
    form.requestSubmit()
    for (let waited = 0; waited < 60000; waited += 200) {
      await wait(200)
      if (liveNow.current) return { ok: true, note: 'The stream is starting.' }
      const problem = sheet.open && sheet.querySelector('[role=alert]')?.textContent
      if (problem) return { ok: false, note: 'It did not start. ' + problem }
      if (!sheet.open && waited > 5000) break
    }
    return {
      ok: false,
      note: 'The stream did not start. The person can press Go live to try again.',
    }
  }
  useNews({ desktop, options, busy: outputs.busy, say, openGoLive, setHold, report })
  // Ended from the card that appears after a crash, so no output was running here to notice it.
  const onHold = useRef(false)
  useEffect(() => {
    if (onHold.current && !hold && !live) report.end('')
    onHold.current = !!hold
  }, [hold, live])
  const assistant = useAssistant({
    desktop,
    say,
    reveal: () => setTab('assistant'),
    studio: {
      desktop,
      media,
      options,
      update,
      scene,
      selectScene,
      saveScene,
      deleteScene,
      available,
      active,
      pending,
      toggle,
      muted,
      setMuted,
      live,
      recording,
      canStart,
      openGoLive,
      goLiveOpen: () => !!goLive.current.open,
      goLiveOn: () =>
        [goLive.current.dataset.platform, goLive.current.dataset.second].filter(Boolean),
      startStream,
      report: report.last,
      music,
      chooseSound: sources.chooseSound,
      start: outputs.start,
      stop: outputs.stop,
      chat: chat.state,
      logo: extras.logo,
      clips,
      pictures,
      youtube,
      streams: outputs.streams,
      seen: outputs.seen,
      openPanel(name) {
        const open = {
          settings: () => settings.current.showModal(),
          scene_design: editCards,
          scene_editor: () => editor.current.open(scene),
          logo_and_music: () => setTab('controls'),
          chat: () => setTab('chat'),
          clips: () => clipList.current.showModal(),
          stream_details: youtube.channel ? openDetails : openGoLive,
        }[name]
        open?.()
        return !!open
      },
    },
  })

  return (
    <main className={focus ? 'focus' : ''}>
      <Header
        {...{ options, update, outputs, canStart, openGoLive, clips }}
        openSettings={() => settings.current.showModal()}
      />
      <section>
        <article>
          <Stage
            name={scenes[scene]}
            own={own}
            {...{
              canvas,
              media,
              width,
              scene,
              options,
              update,
              active,
              live,
              focus,
              setFocus,
              edit,
              setTall,
              phase,
            }}
            note={
              (live === 'Sending' || recording === 'Recording') && (
                <HeardNote
                  {...{ scene, active, selectScene, pending }}
                  kind={options.kind}
                  muted={muted.mic}
                  unmute={() => setMuted((prev) => ({ ...prev, mic: false }))}
                  turnOn={() => toggle('mic')}
                />
              )
            }
          >
            {scene === 'intro' && !phase && !active.screen && !active.camera && (
              <QuickStart begin={quickStart} pending={pending} />
            )}
          </Stage>
          <Visible value={visible}>
            <SceneShelf
              keys={!!desktop && options.hotkeys}
              create={() => editor.current.open()}
              edit={editCards}
              {...{ setKind, pending, scene, selectScene, active, media, options, live }}
              pictures={pictures.version}
            />
          </Visible>
        </article>
        <SidePanel {...{ tab, setTab }} unread={chat.unread}>
          {{
            controls: (
              <>
                <Sources
                  {...{ sources, options, update, reading }}
                  keys={!!desktop && options.hotkeys}
                  openSettings={() => settings.current.showModal()}
                />
                {active.camera && (
                  <CameraPanel {...{ options, update, desktop, media, active, sources }} />
                )}
                <Visible value={visible}>
                  <Mixer {...{ active, card, muted, setMuted, options, update, mixer, sources }} />
                </Visible>
                <YoutubePanel {...{ youtube, options, openDetails }} seen={youtube.seen} />
                <ClipsPanel
                  {...{ clips, options, update }}
                  open={() => clipList.current.showModal()}
                />
                <OnScreen {...{ options, update }} chat={chat.state} />
                <Extras
                  {...{ extras, music, options, update, phase }}
                  openPage={desktop?.platformPage}
                />
              </>
            ),
            chat: (
              <ChatPanel
                {...{ chat, options, update, youtube, desktop }}
                reading={tab === 'chat'}
              />
            ),
            assistant: (
              <AssistantPanel
                {...{ assistant, card, scene, live }}
                available={!!desktop?.assistant}
                sceneName={scenes[scene]}
                recording={!!recording}
                camera={!!active.camera}
                screen={!!active.screen}
                mic={sounding('mic')}
                sound={sounding('sound')}
                freeHands={options.freeHands}
                youtube={!!youtube.channel}
                own={options.custom.length > 0}
              />
            ),
          }}
        </SidePanel>
      </section>
      <StatusBar
        {...{ outputs, scene, width, fps }}
        sound={active.sound}
        music={music.playing}
        openReport={report.last && (() => reportCard.current.showModal())}
      />
      <Readiness {...{ desktop, options, update, media, phase, openGoLive }} dialog={readiness} />
      <StreamReport report={report} dialog={reportCard} />
      {hold && <Standby {...{ hold, desktop, outputs, picture }} dismiss={() => setHold(null)} />}
      <LiveCheck {...{ outputs, desktop, youtube }} />
      <StreamDetails {...{ youtube, options, pictures }} seen={youtube.seen} dialog={details} />
      <ClipsDialog clips={clips} dialog={clipList} />
      <Toast {...{ message, offer }} download={outputs.download} dismiss={() => say('')} />
      <SourcePicker desktop={desktop} items={sources.choices} select={sources.pick} />
      <SceneDesigner {...{ design, update, scenes, media, active, pictures }} />
      <SceneEditor
        {...{ editor, options, media, active, live, scene, pictures }}
        save={saveScene}
        remove={deleteScene}
        describe={(name) =>
          assistant.suggest(name ? `Change my scene “${name}”: ` : 'Make me a scene with ')
        }
      />
      <Settings
        {...{ settings, options, update, desktop, phase, labels, active, pending }}
        blocked={blocked}
        checkSetup={() => {
          settings.current.close()
          readiness.current.showModal()
        }}
        devices={sources.devices}
        refresh={sources.refresh}
        chooseCamera={sources.chooseCamera}
      />
      <StreamDialog
        {...{ desktop, scenes, scene, options, update, active, volume, toggle, pending }}
        {...{ youtube, twitch, openDetails, sources, setScene, setTall }}
        dialog={goLive}
        checkSetup={() => {
          goLive.current.close()
          readiness.current.showModal()
        }}
        start={outputs.start}
        recording={recording}
        music={!!music.songs.length && options.musicOn}
      />
    </main>
  )
}
