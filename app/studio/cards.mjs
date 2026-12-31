import { sceneIds, settings } from './actions.mjs'
import { kinds, sceneName } from './scenes.mjs'
import { sameName } from '../media/layouts.mjs'

// Says what the assistant is doing in the words the studio uses.
const sources = { camera: 'Camera', microphone: 'Microphone', screen: 'Screen' }
const channels = { microphone: 'Microphone', system_audio: 'Game and PC sound', music: 'Music' }
const outputs = {
  start_recording: ['Starting a recording', 'Choose where to save it'],
  stop_recording: ['Stopping the recording', 'Recording saved'],
  start_stream: ['Starting your stream', 'Stream started'],
  open_go_live: ['Opening Go live', 'Go live is open'],
  end_stream: ['Ending the stream', 'Stream ended'],
}
const panels = {
  settings: 'Settings',
  scene_design: 'Title cards',
  scene_editor: 'Scene editor',
  logo_and_music: 'Logo and music',
  chat: 'Chat',
  clips: 'My clips',
  stream_details: 'Stream details',
}
const settingNames = {
  stream_kind: 'What you stream',
  sound_viewers_hear: 'What viewers hear',
  clips_ready: 'Keep clips ready',
  clip_seconds: 'Clip length',
  music_in_every_scene: 'Soft music in every scene',
  camera_left_right: 'Your place in the camera',
  lower_game_audio_while_speaking: 'Quieter game while you talk',
  hide_desktop_when_game_closes: 'Hide desktop when a game closes',
  save_copy_of_stream: 'Keep a copy of the stream',
  camera_up_down: 'Your height in the camera',
  hide_vopicast_from_viewers: 'Hide Vopicast from viewers',
  about_the_person: 'What I know about you',
  title_cards_move: 'Moving title cards',
  keep_live_if_window_crashes: 'Stay live if Vopicast crashes',
}
const capital = (words) => words.charAt(0).toUpperCase() + words.slice(1)

function settingValue({ setting, value }, options) {
  const known = Object.hasOwn(settings, setting) && settings[setting]
  const patch = known && known.parse(String(value), options)
  if (setting === 'about_the_person') return 'Saved'
  const now = String(patch ? known.read({ ...options, ...patch }) : value)
  return setting === 'stream_kind' ? (kinds[now]?.name ?? now) : capital(now.replaceAll('_', ' '))
}

// doing: while it runs. done: after it worked. subject: what stayed the same if it did not.
export function cardFor(name, input = {}, { options, desktop }) {
  switch (name) {
    case 'change_scene': {
      const own = options.custom.find((scene) => sameName(scene.name, input.name ?? ''))
      const id = input.scene === 'my_scene' ? own?.id : sceneIds[input.scene]
      const title = own && id === own.id ? own.name : sceneName(options.kind, id) || 'Scene'
      return {
        icon: 'scene',
        doing: `Switching to ${title}`,
        done: title,
        detail: 'Now showing',
        subject: title,
        scene: title,
      }
    }
    case 'save_scene': {
      const title = String(input.name || 'Your scene')
      return {
        icon: 'scene',
        doing: `Building ${title}`,
        done: title,
        detail: input.replaces ? 'Scene updated' : 'New scene',
        subject: title,
        scene: title,
      }
    }
    case 'delete_scene':
      return {
        icon: 'scene',
        doing: `Deleting ${input.name}`,
        done: `${input.name} deleted`,
        subject: input.name,
      }
    case 'set_source': {
      const what = sources[input.source] ?? 'Source'
      const picking = input.source === 'screen' && input.on && desktop
      return {
        icon: input.source,
        doing: `Turning ${what.toLowerCase()} ${input.on ? 'on' : 'off'}`,
        done: picking ? 'Pick what to share' : `${what} ${input.on ? 'on' : 'off'}`,
        subject: what,
        off: !input.on,
      }
    }
    case 'set_volume': {
      const what = channels[input.channel] ?? 'Sound'
      const level = Math.round(
        Math.min(input.channel === 'music' ? 100 : 150, Math.max(0, input.level || 0)),
      )
      return {
        icon: input.channel,
        doing: `Setting ${what}`,
        done: what,
        value: level + '%',
        subject: what,
      }
    }
    case 'set_mute': {
      const what = channels[input.channel] ?? 'Sound'
      return {
        icon: input.channel,
        doing: `${input.muted ? 'Muting' : 'Unmuting'} ${what.toLowerCase()}`,
        done: `${what} ${input.muted ? 'muted' : 'unmuted'}`,
        subject: what,
        off: input.muted,
      }
    }
    case 'change_setting': {
      const what =
        settingNames[input.setting] ?? capital(String(input.setting).replaceAll('_', ' '))
      return {
        icon: 'setting',
        doing: `Changing ${what.toLowerCase()}`,
        done: what,
        value: settingValue(input, options),
        subject: what,
      }
    }
    case 'save_clip':
      return {
        icon: 'output',
        doing: 'Saving a clip',
        done: 'Clip saved',
        subject: 'No clip saved',
      }
    case 'next_song':
      return {
        icon: 'music',
        doing: 'Changing the song',
        done: 'Next song',
        subject: 'Music',
      }
    case 'control_output': {
      const [doing, done] = outputs[input.action] ?? ['Working', 'Done']
      return {
        icon: 'output',
        doing,
        done,
        subject: input.action === 'end_stream' ? 'Still live' : 'Nothing started',
      }
    }
    case 'set_stream_details':
      return {
        icon: 'page',
        doing: 'Writing your YouTube page',
        done: 'YouTube page',
        detail: input.title || 'Updated',
        subject: 'YouTube page',
      }
    case 'make_thumbnail':
      return {
        icon: 'picture',
        doing: 'Making a thumbnail',
        done: 'Thumbnail',
        detail: input.text,
        subject: 'Thumbnail',
        picture: true,
      }
    case 'open_panel':
      return {
        icon: 'panel',
        doing: 'Opening',
        done: `${panels[input.panel] ?? 'Panel'} is open`,
        subject: 'Nothing opened',
      }
    default:
      return null
  }
}
// Results are written for the assistant. This says the same to the person.
export const reason = (note) =>
  note
    .replace('The person said no.', 'You said no.')
    .replace(/^No answer from the person\./, 'No answer.')

// Things worth asking right now. An entry that ends in a space is a start to finish typing.
export function suggestions({ live, card, scene, camera, screen, mic, sound, youtube, own }) {
  const list = []
  const offer = (icon, text) => list.push({ icon, text })
  if (live) {
    if (card) offer('scene', 'I’m back, show my main scene')
    if (mic === 'off') offer('microphone', 'Turn on my microphone')
    if (mic === 'muted') offer('microphone', 'Unmute my microphone')
    if (!card) offer('scene', 'I need a short break')
    if (sound === 'on') offer('sound', 'Make the game quieter')
    if (scene !== 'end') offer('output', 'I’m finishing soon, show my ending')
  } else {
    if (!camera || mic === 'off') offer('camera', 'Turn on my camera and mic')
    if (!screen) offer('screen', 'Share my game')
    offer('output', 'What do I need to go live?')
    if (youtube) offer('page', 'Write a title and description for ')
    if (!own) offer('scene', 'Make a scene with me big on the left and chat on the right')
    offer('setting', 'Change my opening title to ')
  }
  return list.slice(0, 4)
}
