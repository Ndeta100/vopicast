import { settle } from '../media/spots.mjs'
import { audiences, clipLengths, corners, labels, profiles } from './options.mjs'
import { kinds, sceneName, sceneOrder } from './scenes.mjs'
import { MOST_SCENES, newId, overlaps, sameName, tidyScene } from '../media/layouts.mjs'
import { palettes } from '../media/slates.mjs'
import { hidesRoom, lookOf, looks, tones } from '../media/looks.mjs'
import { MOST_LINKS, places, tidyLinks } from '../media/widgets.mjs'
import { transitions } from '../media/transitions.mjs'
import { channelName } from '../chat/twitch.mjs'
import { platforms } from '../media/platforms.mjs'
import { review } from './report.mjs'

// Carries out what the assistant asks for. Its tool list is in desktop/assistant/tools.cjs.
export const sceneIds = {
  starting_soon: 'intro',
  screen_and_camera: 'mix',
  side_by_side: 'duo',
  screen_only: 'screen',
  camera_only: 'camera',
  break: 'break',
  ending: 'end',
}
const sourceIds = { camera: 'camera', microphone: 'mic', screen: 'screen' }
const channelIds = { microphone: 'mic', system_audio: 'screen', music: 'music' }

const watchers = { everyone: 'public', with_the_link: 'unlisted', only_me: 'private' }

const nameOf = (options, picture) => options.pictures.find(({ id }) => id === picture)?.name ?? ''
const yes = (note) => ({ ok: true, note })
const no = (note) => ({ ok: false, note })

const text = (key, max) => ({
  read: (o) => o[key],
  parse: (value) => (value.trim() ? { [key]: value.trim().slice(0, max) } : null),
  accepts: 'any text up to ' + max + ' letters',
})
const toggle = (key) => ({
  read: (o) => (o[key] ? 'on' : 'off'),
  parse: (value) => (/^(on|off)$/i.test(value) ? { [key]: value.toLowerCase() === 'on' } : null),
  accepts: 'on or off',
})
const choice = (key, values) => ({
  read: (o) => String(o[key]),
  parse(value) {
    const found = values.find((item) => String(item).toLowerCase() === value.trim().toLowerCase())
    return found ? { [key]: found } : null
  },
  accepts: values.join(', '),
})
const number = (key, min, max) => ({
  read: (o) => String(o[key]),
  parse(value) {
    const n = parseFloat(value)
    return Number.isFinite(n) ? { [key]: Math.min(max, Math.max(min, n)) } : null
  },
  accepts: `a number from ${min} to ${max}`,
})

const whole = (key, min, max) => {
  const made = number(key, min, max)
  return {
    ...made,
    parse(value) {
      const patch = made.parse(value)
      return patch && { [key]: Math.round(patch[key]) }
    },
  }
}
// One of the person's own pictures by its name, or none.
const picture = (key) => ({
  read: (o) => nameOf(o, o[key]) || 'none',
  parse(value, options) {
    if (/^none$/i.test(value.trim())) return { [key]: '' }
    const found = options?.pictures.find(({ name }) => sameName(name, value))
    return found ? { [key]: found.id } : null
  },
  accepts: 'none, or a name from my_pictures',
})
const part = (key, accepts) => ({
  read: (o) => String(Math.round(o[key] * 100)),
  parse(value) {
    const n = parseFloat(value)
    return Number.isFinite(n) ? { [key]: Math.min(100, Math.max(0, n)) / 100 } : null
  },
  accepts,
})
const tone = (key) => whole(key, tones[key].min, tones[key].max)
const rooms = { none: 'as_it_is', blur: 'blur', remove: 'remove', green: 'green_screen' }

export const settings = {
  channel_name: text('brand', 28),
  opening_title: text('title', 26),
  opening_subtitle: text('tagline', 60),
  break_title: text('pause', 26),
  ending_title: text('ending', 26),
  stream_kind: choice('kind', Object.keys(kinds)),
  opening_colors: choice('theme', Object.keys(palettes)),
  break_colors: choice('pauseTheme', Object.keys(palettes)),
  ending_colors: choice('endTheme', Object.keys(palettes)),
  opening_picture: picture('titlePicture'),
  break_picture: picture('pausePicture'),
  ending_picture: picture('endPicture'),
  title_cards_move: toggle('cardMotion'),
  scene_transition: choice('transition', transitions),
  camera_position: {
    read: ({ x, y }) => corners.find((_, i) => x === i % 2 && y === Math.floor(i / 2)) || 'custom',
    parse(value) {
      const i = corners.findIndex((name) => name.toLowerCase() === value.trim().toLowerCase())
      return i < 0 ? null : { x: i % 2, y: Math.floor(i / 2) }
    },
    accepts: corners.join(', '),
  },
  camera_shape: choice('shape', ['Circle', 'Square', 'Wide']),
  camera_size: number('size', 100, 480),
  camera_zoom: number('zoom', 1, 3),
  camera_left_right: part(
    'cameraX',
    'a number from 0 (person moves left) to 100 (right), 50 is the middle',
  ),
  camera_up_down: part('cameraY', 'a number from 0 (up) to 100 (down), 50 is the middle'),
  camera_resolution: { ...choice('cameraHeight', [480, 720, 1080, 2160]), off: 'camera' },
  camera_frame_rate: { ...choice('cameraFps', [30, 60]), off: 'camera' },
  camera_light: {
    read: (o) => (o.autoLight ? 'auto' : String(o.light)),
    parse(value) {
      if (/^auto/i.test(value.trim())) return { autoLight: true }
      const n = parseFloat(value)
      return Number.isFinite(n) ? { autoLight: false, light: Math.min(100, Math.max(0, n)) } : null
    },
    accepts: 'auto, or a number from 0 to 100',
  },
  camera_look: {
    read: lookOf,
    parse(value) {
      const name = Object.keys(looks).find(
        (item) => item.toLowerCase() === value.trim().toLowerCase(),
      )
      return name ? { ...looks[name] } : null
    },
    accepts: Object.keys(looks).join(', '),
  },
  camera_contrast: tone('camContrast'),
  camera_color: tone('camColor'),
  camera_warmth: tone('camWarmth'),
  camera_tint: tone('camTint'),
  camera_sharpness: tone('camSharp'),
  camera_smooth_skin: tone('camSmooth'),
  camera_background: {
    read: (o) => rooms[o.camBackground],
    parse(value) {
      const wanted = value.trim().toLowerCase().replace(/ /g, '_')
      const found = Object.keys(rooms).find((id) => rooms[id] === wanted)
      return found ? { camBackground: found } : null
    },
    accepts: Object.values(rooms).join(', '),
  },
  camera_border: {
    read: (o) => o.frameColor,
    parse(value) {
      const wanted = value.trim().toLowerCase()
      return /^(theme|none|#[0-9a-f]{6})$/.test(wanted) ? { frameColor: wanted } : null
    },
    accepts: 'theme, none or a color such as #ff4d6d',
  },
  camera_shadow: toggle('frameShadow'),
  show_goal: toggle('goalOn'),
  goal_text: text('goalText', 30),
  goal_now: whole('goalNow', 0, 999999),
  goal_target: whole('goalEnd', 1, 999999),
  goal_position: choice('goalPlace', places),
  countdown: {
    read: (o) => (o.timerOn && o.timerEnd > Date.now() ? 'running' : 'off'),
    parse(value) {
      if (/^off$/i.test(value.trim())) return { timerOn: false, timerEnd: 0 }
      const minutes = Math.round(parseFloat(value))
      return minutes >= 1 && minutes <= 600
        ? { timerOn: true, timerMinutes: minutes, timerEnd: Date.now() + minutes * 60000 }
        : null
    },
    accepts: 'a number of minutes from 1 to 600, which starts it, or off',
  },
  countdown_text: text('timerText', 30),
  countdown_position: choice('timerPlace', places),
  show_latest_supporter: toggle('latestOn'),
  show_links: toggle('linksOn'),
  my_links: {
    read: (o) => o.links.join(', '),
    parse(value) {
      const given = value.split(/[,\n]/).map((link) => link.trim())
      const links = tidyLinks(given)
      // Never keep half a link.
      const whole = links.length && links.join() === given.filter(Boolean).join()
      return whole ? { links } : null
    },
    accepts: `up to ${MOST_LINKS} links of at most 40 letters, separated by commas, exactly as the person gave them. Longer ones fit in about_the_person`,
  },
  links_position: choice('linksPlace', places),
  screen_zoom: number('screenZoom', 1, 3),
  screen_left_right: part(
    'screenX',
    'a number from 0 (left side shows) to 100 (right side), 50 is the middle',
  ),
  screen_up_down: part('screenY', 'a number from 0 (top shows) to 100 (bottom), 50 is the middle'),
  screen_edges: {
    read: (o) => (o.screenSides === null ? 'automatic' : String(o.screenSides)),
    parse(value) {
      if (value.trim().toLowerCase() === 'automatic') return { screenSides: null }
      const n = parseFloat(value)
      return Number.isFinite(n) ? { screenSides: Math.min(100, Math.max(0, Math.round(n))) } : null
    },
    accepts: 'automatic or a number from 0 to 100',
  },
  mirror_camera: toggle('mirror'),
  fill_screen: {
    read: (o) => (o.fill === null ? 'automatic' : o.fill ? 'on' : 'off'),
    parse: (value) =>
      ({ on: { fill: true }, off: { fill: false }, automatic: { fill: null } })[
        value.trim().toLowerCase()
      ] || null,
    accepts: 'on, off or automatic',
  },
  channel_label: toggle('lower'),
  show_logo: { ...toggle('logoOn'), needs: 'logo' },
  logo_position: choice('logoCorner', corners),
  logo_size: number('logoSize', 60, 300),
  play_music: { ...toggle('musicOn'), needs: 'music' },
  music_in_every_scene: toggle('musicInGame'),
  shuffle_music: toggle('musicShuffle'),
  chat_on_stream: toggle('chatOnStream'),
  alerts_on_stream: toggle('alertsOnStream'),
  tall_picture: { ...toggle('tall'), idle: true },
  tall_layout: {
    read: (o) => (o.tallLayout === 'float' ? 'camera_over_game' : 'camera_above_game'),
    parse: (value) =>
      ({ camera_over_game: { tallLayout: 'float' }, camera_above_game: { tallLayout: 'stack' } })[
        value.trim().toLowerCase().replace(/ /g, '_')
      ] || null,
    accepts: 'camera_above_game or camera_over_game',
  },
  quality: { ...choice('quality', Object.keys(profiles)), idle: true },
  sound_viewers_hear: {
    read: (o) => (o.onlyApp ? 'only_game' : 'everything'),
    parse: (value) =>
      ({ only_game: { onlyApp: true }, everything: { onlyApp: false } })[
        value.trim().toLowerCase().replace(/ /g, '_')
      ] || null,
    accepts: 'only_game or everything',
  },
  clips_ready: toggle('clips'),
  clip_seconds: choice('clipSeconds', clipLengths),
  upright_clips: toggle('clipUpright'),
  lower_game_audio_while_speaking: toggle('duck'),
  hide_desktop_when_game_closes: toggle('gameGuard'),
  save_copy_of_stream: toggle('keepCopy'),
  hide_vopicast_from_viewers: toggle('hideSelf'),
  voice_cleanup: { ...toggle('voice'), off: 'mic' },
  strong_noise_removal: {
    ...toggle('aiNoise'),
    // Part of voice cleanup, so it cannot work without it.
    read: (o) => (o.voice && o.aiNoise ? 'on' : 'off'),
    parse(value) {
      const change = toggle('aiNoise').parse(value)
      return change?.aiNoise ? { ...change, voice: true } : change
    },
    off: 'mic',
  },
  reconnect_by_itself: { ...toggle('reconnect'), idle: true },
  keep_live_if_window_crashes: { ...toggle('continuity'), idle: true },
  separate_audio_tracks: { ...toggle('stems'), idle: true },
  keyboard_shortcuts: toggle('hotkeys'),
  // The name stays on this PC.
  twitch_chat_channel: {
    read: (o) => (o.channel ? 'chosen' : 'none'),
    parse(value) {
      if (/^none$/i.test(value.trim())) return { channel: '' }
      const channel = channelName(value)
      return channel ? { channel } : null
    },
    accepts: 'a Twitch channel name, or none',
  },
  about_the_person: {
    ...text('aboutMe', 1000),
    parse: (value) =>
      /^none$/i.test(value.trim())
        ? { aboutMe: '' }
        : value.trim()
          ? { aboutMe: value.trim().slice(0, 1000) }
          : null,
  },
  app_theme: {
    read: (o) => (o.appearance === 'night' ? 'dark' : 'light'),
    parse: (value) =>
      ({ dark: { appearance: 'night' }, light: { appearance: 'day' } })[value.toLowerCase()] ||
      null,
    accepts: 'dark or light',
  },
}

function lastStream(data) {
  const { title, facts, advices } = review(data)
  return {
    result: title,
    ...Object.fromEntries(facts.map(({ name, text }) => [name, text])),
    next_time: advices,
  }
}

// What the assistant is told with each message. No keys, chat, window names or pictures.
export function describe({
  options,
  active,
  muted,
  scene,
  live,
  recording,
  chat,
  logo,
  youtube,
  seen,
  streams = [],
  clips,
  report,
}) {
  const named = Object.entries(sceneIds).find(([, id]) => id === scene)?.[0]
  const own = options.custom.find(({ id }) => id === scene)
  const onOff = (value) => (value ? 'on' : 'off')
  return {
    scene: named ?? 'my_scene',
    ...(own ? { my_scene_showing: own.name } : {}),
    my_scenes: options.custom.map(({ id, ...rest }) => ({
      ...rest,
      pieces: rest.pieces.map(({ picture, ...piece }) =>
        picture ? { ...piece, text: nameOf(options, picture) } : piece,
      ),
    })),
    my_pictures: options.pictures.map(({ name }) => name),
    // The same scene has another name for games than for tutorials, so say what the buttons say.
    scene_buttons: Object.fromEntries(
      Object.entries(sceneIds)
        .filter(([, id]) => sceneOrder(options.kind, options.tall).includes(id))
        .map(([key, id]) => [key, sceneName(options.kind, id)]),
    ),
    stream: live || 'off',
    streaming_to: streams.map(({ name, phase }) => `${name}: ${phase}`),
    clips: clips?.available
      ? { on: 'ready', off: 'waiting', unable: 'not_possible' }[clips.state]
      : 'not_available',
    viewers_can_see_stream: live === 'Sending' ? (seen ? 'yes' : 'not confirmed yet') : 'no',
    recording: recording || 'off',
    camera: onOff(active.camera),
    screen: onOff(active.screen),
    microphone: active.mic ? (muted.mic ? 'muted' : 'on') : 'off',
    system_audio: active.sound ? (muted.screen ? 'muted' : 'on') : 'off',
    volumes: { microphone: options.mic, system_audio: options.screen, music: options.music },
    logo_chosen: !!logo,
    acts_without_asking: options.freeHands ? 'yes' : 'no',
    ...(report ? { last_stream: lastStream(report) } : {}),
    songs: options.songs.length,
    chat: chat === 'on' ? 'connected' : 'not connected',
    youtube: !youtube?.ready
      ? 'not_available'
      : !youtube.channel
        ? 'not signed in'
        : {
            title: options.streamTitle,
            description: options.streamAbout,
            who_can_watch: audiences[options.streamFor].name,
            thumbnail: youtube.thumbnail ? 'chosen' : 'none',
          },
    settings: Object.fromEntries(
      Object.entries(settings).map(([name, setting]) => [name, setting.read(options)]),
    ),
  }
}

export async function perform(name, input, studio) {
  const { options, active, live, recording, update } = studio
  const enabling = 'You are live. '
  // Changes that are easy to undo. The person can allow them once and for all. Being seen or heard,
  // going live, ending a stream and deleting always need a yes of their own.
  const agreed = (question) => (options.freeHands ? true : studio.confirm(question))
  switch (name) {
    case 'change_scene': {
      const mine = options.custom.find(({ name }) => sameName(name, input.name ?? ''))
      const id = input.scene === 'my_scene' ? mine?.id : sceneIds[input.scene]
      if (!id) return no('There is no such scene.')
      if (id === mine?.id && !studio.available(id))
        return no(`${mine.name} needs its screen or camera on.`)
      if (id === 'duo' && options.tall)
        return no('There is no room side by side in a tall picture. Use screen_and_camera.')
      if (mine && id === mine.id && !!mine.tall !== !!options.tall)
        return no(`${mine.name} was made for the ${mine.tall ? 'tall' : 'wide'} picture.`)
      if (!studio.available(id))
        return no(
          `${sceneName(options.kind, id)} needs ${/mix|duo/.test(id) ? 'the screen or camera' : 'the ' + id} on.`,
        )
      studio.selectScene(id)
      return yes(`Now showing ${id === mine?.id ? mine.name : sceneName(options.kind, id)}.`)
    }
    case 'save_scene': {
      const old = options.custom.find(({ name }) => sameName(name, input.replaces ?? ''))
      if (input.replaces?.trim() && !old)
        return no('There is no own scene with that name. my_scenes lists them.')
      const wants = (input.pieces ?? []).map((piece) => {
        if (piece?.kind !== 'picture') return piece
        const found = options.pictures.find(({ name }) => sameName(name, piece.text ?? ''))
        return { ...piece, picture: found?.id }
      })
      if (wants.some((piece) => piece?.kind === 'picture' && !piece.picture))
        return no(
          'There is no picture with that name. my_pictures lists them. The person adds new ones with Add Picture in the scene editor.',
        )
      const scene = tidyScene({
        ...input,
        pieces: wants,
        id: old?.id ?? newId(),
        tall: old ? old.tall : options.tall,
      })
      if (!scene) return no('Give the scene a name.')
      if (!scene.pieces.length) return no('Add at least one piece. Text needs words.')
      const taken = options.custom.find(
        ({ id, name }) => id !== scene.id && sameName(name, scene.name),
      )
      if (taken) return no('That name is taken. Use replaces to change that scene, or a new name.')
      if (!old && options.custom.length >= MOST_SCENES)
        return no(`There is room for ${MOST_SCENES} own scenes. One has to be deleted first.`)
      if (
        live &&
        scene.id === studio.scene &&
        !(await agreed(`${enabling}Change the scene viewers see now?`))
      )
        return no('The person said no. Nothing changed.')
      const showing = studio.saveScene(scene)
      const covered = overlaps(scene.pieces)
      return yes(
        [
          `Saved ${scene.name}.`,
          showing ? 'It is showing now.' : 'It is in the scene list.',
          covered.length ? `Check this is intended, else save again: ${covered.join('; ')}.` : '',
        ]
          .join(' ')
          .trim(),
      )
    }
    case 'delete_scene': {
      const scene = options.custom.find(({ name }) => sameName(name, input.name ?? ''))
      if (!scene) return no('There is no own scene with that name.')
      if (scene.id === studio.scene && live) return no('Viewers see it now. Change scene first.')
      if (!(await studio.confirm(`Delete your scene “${scene.name}”?`)))
        return no('The person said no. The scene is still there.')
      studio.deleteScene(scene.id)
      return yes('Deleted.')
    }
    case 'set_source': {
      const id = sourceIds[input.source]
      if (!id || typeof input.on !== 'boolean') return no('There is no such source.')
      if (!!active[id] === input.on) return yes(`It was already ${input.on ? 'on' : 'off'}.`)
      if (studio.pending) return no('Another source is still starting.')
      if (!input.on) {
        await studio.toggle(id)
        return yes('Turned off.')
      }
      // Viewers must never see or hear someone who did not mean to be seen.
      if (live && !(await studio.confirm(`${enabling}Turn on your ${input.source}?`)))
        return no('The person said no. Nothing changed.')
      const started = await studio.toggle(id)
      if (id === 'screen' && studio.desktop)
        return yes('A list of screens and windows is open. The person still has to pick one.')
      return started ? yes('Turned on.') : no(`${labels[id]} could not start. It may be in use.`)
    }
    case 'set_volume': {
      const id = channelIds[input.channel]
      if (!id || !Number.isFinite(input.level)) return no('Give a volume as a number.')
      const level = Math.round(Math.min(id === 'music' ? 100 : 150, Math.max(0, input.level)))
      update({ [id]: level })
      return yes(`Volume is ${level}%.`)
    }
    case 'set_mute': {
      const id = channelIds[input.channel]
      if (!id || id === 'music' || typeof input.muted !== 'boolean') return no('Unknown channel.')
      if (id === 'mic' ? !active.mic : !active.sound) return no('That sound is off.')
      if (
        live &&
        !input.muted &&
        !(await studio.confirm(
          `${enabling}Let viewers hear your ${input.channel.replace('_', ' ')}?`,
        ))
      )
        return no('The person said no. Nothing changed.')
      studio.setMuted((now) => ({ ...now, [id]: input.muted }))
      return yes(input.muted ? 'Muted.' : 'Unmuted.')
    }
    case 'change_setting': {
      const setting = Object.hasOwn(settings, input.setting) && settings[input.setting]
      if (!setting) return no('There is no such setting.')
      if (setting.idle && (live || recording))
        return no('This cannot change during a stream or recording.')
      if (setting.off && active[setting.off])
        return no(`Turn the ${setting.off === 'mic' ? 'microphone' : 'camera'} off first.`)
      const read = setting.parse(String(input.value), options)
      if (!read) return no('Not accepted. Use ' + setting.accepts + '.')
      const patch = settle(options, read)
      const missing =
        setting.needs === 'logo' ? !studio.logo : setting.needs && !options.songs.length
      if (missing && String(input.value).toLowerCase() === 'on')
        return no('No file chosen yet. Open the logo_and_music panel so the person can pick one.')
      // Never show viewers a room that someone chose to hide without asking first.
      if (
        live &&
        hidesRoom(options) &&
        patch.camBackground === 'none' &&
        !(await studio.confirm(`${enabling}Show the room behind you?`))
      )
        return no('The person said no. Their room stays hidden.')
      // These two can let viewers in on something private.
      const reveals =
        (patch.hideSelf === false && options.hideSelf && 'Let viewers see Vopicast?') ||
        (patch.onlyApp === false && options.onlyApp && 'Let viewers hear every sound of this PC?')
      if (live && reveals && !(await studio.confirm(enabling + reveals)))
        return no('The person said no. Nothing changed.')
      if ('onlyApp' in patch) studio.chooseSound?.(patch.onlyApp)
      update(patch)
      return yes('Changed to ' + setting.read({ ...options, ...patch }) + '.')
    }
    case 'save_clip': {
      if (!studio.clips?.available) return no('Clips are not available here.')
      if (studio.clips.state !== 'on')
        return no(
          options.clips
            ? 'No clip is ready. The screen has to be shared, or a stream or recording running.'
            : 'Clips are switched off. Change the clips_ready setting first.',
        )
      return (await studio.clips.save())
        ? yes('The clip is saved. The clips panel shows it.')
        : no('The clip could not be saved.')
    }
    case 'next_song': {
      if (!options.songs.length) return no('There are no songs yet. Open the logo_and_music panel.')
      if (!studio.music?.playing) return no('No music is playing now.')
      studio.music.skip()
      return yes('The next song is playing.')
    }
    case 'control_output':
      if (input.action === 'start_stream') {
        if (live) return yes('The stream is already running.')
        if (!studio.canStart) return no('Turn on a screen or camera first.')
        if (studio.goLiveOpen())
          return no('The Go live window is open. The person can press Start stream there.')
        const places = studio.goLiveOn()
        const named = places.filter((id) => id !== 'custom').map((id) => platforms[id].name)
        const showing =
          options.custom.find(({ id }) => id === studio.scene)?.name ??
          sceneName(options.kind, studio.scene)
        const heard = active.mic && !studio.muted.mic ? '' : ' Your microphone is off.'
        const where = named.length ? ' on ' + named.join(' and ') : ''
        const watch = places.includes('youtube') && options.streamFor === 'public'
        const open = watch ? ' Everyone can watch on YouTube.' : ''
        if (
          !(await studio.confirm(
            `Start your stream${where} now? Viewers will see “${showing}”.${heard}${open}`,
          ))
        )
          return no('The person said no. No stream was started.')
        return studio.startStream()
      }
      if (input.action === 'open_go_live') {
        if (live) return yes('The stream is already running.')
        if (!studio.canStart) return no('Turn on a screen or camera first.')
        studio.openGoLive()
        return yes('The Go live window is open. The person has to press Start stream.')
      }
      if (input.action === 'start_recording') {
        if (recording) return yes('Already recording.')
        if (!studio.canStart) return no('Turn on a screen or camera first.')
        studio.start()
        return yes('The person is being asked where to save the recording. It starts after that.')
      }
      if (input.action === 'stop_recording') {
        if (!recording) return yes('Nothing is being recorded.')
        studio.stop('recording')
        return yes('Recording stopped and saved.')
      }
      if (input.action === 'end_stream') {
        if (!live) return yes('There is no stream running.')
        if (!(await studio.confirm('End your stream now?')))
          return no('The stream is still running.')
        studio.stop('live')
        return yes('The stream is ending.')
      }
      return no('Unknown action.')
    case 'set_stream_details': {
      const { youtube } = studio
      if (!youtube?.ready) return no('YouTube sign-in is not set up in this copy of Vopicast.')
      const plain = (value, max) =>
        String(value ?? '')
          .replace(/[<>]/g, '')
          .trim()
          .slice(0, max)
      const title = plain(input.title, 100)
      const about = plain(input.description, 4000)
      const privacy = watchers[input.who_can_watch]
      const changes = {
        ...(title ? { streamTitle: title } : {}),
        ...(about ? { streamAbout: about } : {}),
        ...(privacy ? { streamFor: privacy } : {}),
      }
      if (!Object.keys(changes).length) return no('Nothing to change was given.')
      if (youtube.link && privacy)
        return no('Who can watch cannot change here during a stream. Use YouTube Studio.')
      if (youtube.link && !(await agreed(`Change this on YouTube now? ${title || about}`)))
        return no('The person said no. Nothing changed.')
      const result = await youtube.save(changes)
      if (!result.ok) return no(result.note)
      return yes(
        youtube.link
          ? 'Changed on YouTube.'
          : 'Saved for the next stream.' +
              (youtube.channel ? '' : ' The person still has to press Continue with YouTube.'),
      )
    }
    case 'make_thumbnail': {
      const { youtube } = studio
      if (!youtube?.ready) return no('YouTube sign-in is not set up in this copy of Vopicast.')
      const words = String(input.text ?? '')
        .trim()
        .slice(0, 48)
      if (!words || !['Tide', 'Iris', 'Ember'].includes(input.colors))
        return no('Give a few words and one of the colors.')
      const from = { artwork: '', stream_picture: 'stream', camera: 'camera', screen: 'screen' }
      const own = options.pictures.find(({ name }) => sameName(name, input.picture_name ?? ''))
      const wanted = input.background === 'my_picture' ? own?.id : from[input.background]
      if (wanted === undefined)
        return no(
          input.background === 'my_picture'
            ? 'There is no picture with that name. my_pictures lists them. The person adds one in the stream_details panel under Design one.'
            : 'There is no such background.',
        )
      if (youtube.shows?.[wanted] === false)
        return no(
          wanted === 'stream'
            ? 'A title card is showing, so there is no stream picture. Use screen or camera, or change scene.'
            : `The ${wanted} is off. Turn it on first, or use something else.`,
        )
      const thumbnail = await youtube.makeThumbnail({
        ...{ text: words, colors: input.colors, from: wanted },
        beside: input.place !== 'behind_words',
      })
      // A new look at the person or their screen is never shown without a yes.
      const ask = ['camera', 'screen'].includes(wanted) ? studio.confirm : agreed
      if (youtube.link && !(await ask(`Put the new “${words}” thumbnail on YouTube now?`)))
        return no('The person said no. Nothing changed.')
      const result = await youtube.save({ thumbnail })
      if (!result.ok) return no(result.note)
      return yes(
        youtube.link
          ? 'The new thumbnail is on YouTube.'
          : 'Made and saved. It shows in the Controls tab and in the Go live window.',
      )
    }
    case 'open_panel':
      if (!studio.openPanel(input.panel)) return no('There is no such panel.')
      return yes('It is open.')
    default:
      return no('Unknown action.')
  }
}
