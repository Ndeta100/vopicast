import { tidyScenes } from '../media/layouts.mjs'
import { tidyLens } from '../media/lens.mjs'
import { lookDefaults, tidyLook } from '../media/looks.mjs'
import { MOST_PICTURES } from '../media/pictures.mjs'
import { kinds } from './scenes.mjs'
import { tidyFiles, tidySongs } from './songs.mjs'
import { splitOf } from '../media/frame.mjs'
import { tidySpots } from '../media/spots.mjs'
import { transitions } from '../media/transitions.mjs'
import { tidyWidgets, widgetDefaults } from '../media/widgets.mjs'

// Everything the studio remembers, with names shared by the window and the assistant.
export const defaults = {
  appearance: 'night',
  kind: 'game',
  custom: [],
  // Upright, for TikTok and other phone apps.
  tall: false,
  hideSelf: true,
  encoder: 'auto',
  // The stream goes on with the real picture and sound if this window breaks.
  continuity: true,
  stems: false,
  nativeMic: false,
  aiNoise: false,
  d3d: false,
  reconnect: true,
  brand: 'Live session',
  title: 'Starting soon',
  pause: 'Be right back',
  ending: 'Thanks for watching',
  tagline: 'Get comfortable. We’ll be live shortly.',
  theme: 'Tide',
  pauseTheme: 'Iris',
  endTheme: 'Ember',
  // Pictures or animations of the person's own behind the title cards, by their id in pictures.
  titlePicture: '',
  pausePicture: '',
  endPicture: '',
  // The artwork behind a title card wanders slowly.
  cardMotion: true,
  // How one scene becomes the next. See media/transitions.mjs.
  transition: 'Automatic',
  // null decides by itself: a very wide screen fills the picture.
  fill: null,
  // How much of the cut edges still shows, in percent. null follows what the game draws there.
  screenSides: null,
  screenZoom: 1,
  screenX: 0.5,
  screenY: 0.5,
  light: 0,
  autoLight: true,
  // null follows what is being streamed: on for games, off for the rest.
  pcSound: null,
  // Leaves out notifications and calls. Works where Windows can tell programs apart.
  onlyApp: true,
  gameGuard: true,
  updates: true,
  lower: false,
  x: 0,
  y: 0,
  since: 6,
  size: 210,
  shape: 'Circle',
  mirror: true,
  quality: '1080p30',
  mic: 90,
  screen: 65,
  zoom: 1,
  ...lookDefaults,
  // What each camera's own controls were set to, by device.
  lenses: {},
  ...widgetDefaults,
  // Things dragged on the picture. See media/spots.mjs.
  spots: {},
  // In a tall picture: the camera above the game, or floating over it.
  tallLayout: 'stack',
  tallCamera: 400,
  cameraX: 0.5,
  cameraY: 0.5,
  cameraHeight: 1080,
  cameraFps: 30,
  autoGain: true,
  duck: true,
  cameraId: '',
  micId: '',
  voice: true,
  keepCopy: false,
  hotkeys: true,
  logoOn: false,
  logoCorner: 'Top right',
  logoSize: 130,
  musicOn: false,
  musicName: '',
  songs: [],
  musicShuffle: false,
  music: 45,
  musicInGame: false,
  musicQuiet: 12,
  clips: true,
  clipSeconds: 30,
  clipUpright: true,
  pictures: [],
  channel: '',
  chatOnStream: false,
  alertsOnStream: true,
  streamTitle: '',
  streamAbout: '',
  streamFor: 'unlisted',
  streamKids: false,
  // What the person wants the assistant to know when it writes for them.
  aboutMe: '',
  // Lets the assistant change things during a stream without asking each time.
  freeHands: false,
}
export const clipLengths = [15, 30, 60]
export const labels = { screen: 'Screen', camera: 'Camera', mic: 'Mic' }
export const audiences = {
  public: { name: 'Everyone', hint: 'Anyone can find and watch it.' },
  unlisted: {
    name: 'With the link',
    hint: 'Only people you send the link to. Good for a first try.',
  },
  private: { name: 'Only me', hint: 'Only you can watch it.' },
}
export const corners = ['Top left', 'Top right', 'Bottom left', 'Bottom right']
// Width, frames per second and megabits per second.
export const profiles = {
  '720p30': [1280, 30, 3.5],
  '1080p30': [1920, 30, 5.5],
  '1080p60': [1920, 60, 8],
}
// Phone apps ask for 30 frames per second and less data.
const upright = { '720p30': [720, 30, 3], '1080p30': [1080, 30, 4.5] }
export function pictureOf({ quality, tall }) {
  const name = tall && !upright[quality] ? '1080p30' : quality
  const [width, fps, rate] = (tall ? upright : profiles)[name]
  return { quality: name, width, fps, rate }
}
// Settings saved before version 2 kept the camera in the corner where most games show the score.
function updated(saved) {
  // Version 3 lowers the game while someone speaks. Without it, voices got lost in a match.
  // Version 4 fits very wide screens by itself.
  // Version 6 undoes a camera size that a first try at repairing pictures had chosen.
  const { since = 1 } = saved
  return {
    since: 6,
    ...(since < 6 && saved.cameraHeight === 480 ? { cameraHeight: 1080 } : {}),
    // Version 5 keeps the stream going when the window breaks.
    ...(since < 5 ? { continuity: true } : {}),
    ...(since < 4 && !saved.fill ? { fill: null } : {}),
    ...(since < 3 ? { duck: true } : {}),
    ...(since < 2 ? { autoLight: !saved.light } : {}),
    ...(since < 2 && saved.x === 0 && saved.y === 1 ? { y: 0 } : {}),
  }
}
const aPicture = (id, pictures) =>
  Array.isArray(pictures) && pictures.some((item) => item?.id === id) ? id : ''
export function restore(saved) {
  if (!saved || !Object.hasOwn(profiles, saved.quality)) return defaults
  return {
    ...defaults,
    ...saved,
    ...updated(saved),
    ...tidyLook(saved),
    ...tidyWidgets(saved),
    spots: tidySpots(saved.spots),
    tallLayout: saved.tallLayout === 'float' ? 'float' : 'stack',
    tallCamera: splitOf(saved),
    lenses: tidyLens(saved.lenses),
    custom: tidyScenes(saved.custom),
    songs: tidySongs(saved.songs),
    pictures: tidyFiles(saved.pictures, MOST_PICTURES),
    clipSeconds: clipLengths.includes(saved.clipSeconds) ? saved.clipSeconds : 30,
    screenSides: Number.isFinite(saved.screenSides)
      ? Math.min(100, Math.max(0, saved.screenSides))
      : null,
    tall: saved.tall === true,
    titlePicture: aPicture(saved.titlePicture, saved.pictures),
    pausePicture: aPicture(saved.pausePicture, saved.pictures),
    endPicture: aPicture(saved.endPicture, saved.pictures),
    cardMotion: saved.cardMotion !== false,
    transition: transitions.includes(saved.transition) ? saved.transition : defaults.transition,
    aboutMe: typeof saved.aboutMe === 'string' ? saved.aboutMe.slice(0, 1000) : '',
    freeHands: saved.freeHands === true,
    kind: Object.hasOwn(kinds, saved.kind) ? saved.kind : defaults.kind,
    appearance: saved.appearance === 'day' ? 'day' : 'night',
    streamFor: Object.hasOwn(audiences, saved.streamFor) ? saved.streamFor : defaults.streamFor,
    encoder: saved.encoder === 'cpu' ? 'cpu' : 'auto',
  }
}
