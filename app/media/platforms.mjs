import { pictureOf } from '../studio/options.mjs'
import { sourcesOf } from './layouts.mjs'
import { isCard } from './scene.mjs'

// Everything a newcomer would otherwise have to look up before their first stream.
export const platforms = {
  twitch: {
    name: 'Twitch',
    server: 'rtmps://ingest.global-contribute.live-video.net:443/app',
    maxKbps: 6000,
    help: 'Twitch: Creator Dashboard → Settings → Stream → Primary Stream key.',
  },
  youtube: {
    name: 'YouTube',
    server: 'rtmps://a.rtmps.youtube.com/live2',
    // Takes a wide or an upright picture. Phones show the upright one full screen.
    either: true,
    help: 'In YouTube Studio, press the copy button (two squares) beside “Key”.',
    // These can hold the picture back until someone presses a button on their page.
    confirm: 'If your picture is there but not live yet, press Go live in YouTube Studio.',
  },
  // Kick shows everyone the same address, but only promises it on its own page.
  kick: {
    name: 'Kick',
    server: '',
    maxKbps: 8000,
    help: 'On that page choose Channel → Stream URL and Key, then copy both.',
  },
  facebook: {
    name: 'Facebook',
    server: 'rtmps://live-api-s.facebook.com:443/rtmp',
    help: 'Facebook Live Producer: Streaming software → Stream key.',
    confirm: 'If your picture is there but not live yet, press Go live in Live Producer.',
  },
  // TikTok gives a new address and key for each stream, and shows people an upright picture.
  tiktok: {
    name: 'TikTok',
    server: '',
    tall: true,
    fresh: true,
    maxKbps: 4500,
    help: 'On that page press Go LIVE, then copy the server URL and the stream key. TikTok makes new ones each time. No key there? TikTok decides which accounts get one, and yours does not have it yet.',
    confirm: 'If you are not live on TikTok yet, check the LIVE Center page.',
  },
  custom: { name: 'Other', server: '', help: 'Copy both values from your streaming service.' },
}
export function platformFor(server) {
  if (!server) return 'twitch'
  if (/^rtmps?:\/\/[^/]*tiktok/i.test(server)) return 'tiktok'
  if (/^rtmps?:\/\/[0-9a-f]{6,}\.global-contribute\.live-video\.net/i.test(server)) return 'kick'
  return Object.keys(platforms).find((id) => platforms[id].server === server) || 'custom'
}

// Kick shows its address without the part that every program has to add.
export const wholeServer = (platform, address) =>
  platform === 'kick' && /^rtmps?:\/\/[^/:]+\/?$/i.test(address)
    ? address.replace(/\/?$/, ':443/app')
    : address

// Whether a platform gets the upright picture. The first one decides when it takes both.
export function tallOn(platform, options, first) {
  const { tall, either } = platforms[platform]
  return platform === 'custom' || (either && first) ? !!options.tall : !!tall
}
// Upload speed all chosen platforms need together, with the sound.
export function upload(places, options) {
  const rates = places.map(({ platform }, i) => {
    const { maxKbps = Infinity } = platforms[platform]
    const shape = tallOn(platform, options, i === 0)
    const { rate } = pictureOf({ ...options, tall: shape })
    return { shape, rate: Math.min(rate, maxKbps / 1000) }
  })
  // Platforms with the same shape share one encode, so they get the lower of the two.
  const total = rates.reduce((sum, { shape }) => {
    const same = rates.filter((item) => item.shape === shape)
    return sum + Math.min(...same.map(({ rate }) => rate)) + 0.2
  }, 0)
  return +total.toFixed(1)
}

// One click per situation. Sources open in this order, the screen picker always comes last.
export const setups = {
  play: {
    name: 'Play a game',
    hint: 'Game, camera, mic and sound',
    sources: ['camera', 'mic'],
    screen: true,
    sound: true,
    options: { duck: true, kind: 'game' },
  },
  talk: {
    name: 'Talk to camera',
    hint: 'Just you and your microphone',
    sources: ['camera', 'mic'],
    options: { kind: 'talk' },
  },
  present: {
    name: 'Show my screen',
    hint: 'Slides, apps or a tutorial',
    sources: ['camera', 'mic'],
    screen: true,
    sound: false,
    options: { kind: 'show' },
  },
}

// Plain-language check of what viewers will see and hear.
export function preflight({
  active,
  scene,
  sceneName,
  micLevel,
  soundLevel,
  music,
  layout,
  platform,
  tall,
  ...screen
}) {
  const { tall: upright = false, either } = platforms[platform] ?? {}
  const shape =
    either && tall
      ? [
          {
            ok: true,
            text: 'Your picture is upright, for phones. People on a computer see it with bars.',
            fix: 'wide',
          },
        ]
      : upright === !!tall || platform === 'custom'
        ? []
        : upright
          ? [{ ok: false, text: 'Your picture is wide. TikTok shows upright video.', fix: 'tall' }]
          : [{ ok: false, text: 'Your picture is upright, made for phones.', fix: 'wide' }]
  if (isCard(scene))
    return [
      ...shape,
      {
        ok: true,
        text: `Viewers will see “${sceneName}” and hear ${music ? 'your music' : 'nothing'}, not you, until you change scene.`,
      },
      active.mic
        ? { ok: true, text: 'Microphone is ready.' }
        : { ok: false, text: 'Microphone is off.', fix: 'mic' },
    ]
  const showing = ['screen', 'camera'].filter(
    (id) =>
      active[id] && (layout ? sourcesOf(layout).includes(id) : ['mix', 'duo', id].includes(scene)),
  )
  const { kind, whole, gameOpen, small, soundState } = screen
  const alone = active.sound === 'app' && soundState === 'failed'
  const playing = kind === 'game' && showing.includes('screen')
  return [
    ...shape,
    showing.length
      ? { ok: true, text: `Viewers will see your ${showing.join(' and ')}.` }
      : layout && !sourcesOf(layout).length
        ? { ok: true, text: `Viewers will see “${sceneName}”.` }
        : { ok: false, text: 'Nothing is on screen in this scene.' },
    !active.mic
      ? { ok: false, text: 'Microphone is off. Viewers will not hear you.', fix: 'mic' }
      : micLevel
        ? { ok: true, text: 'Viewers will hear your microphone.' }
        : { ok: false, text: 'Microphone is muted. Viewers will not hear you.' },
    ...(small && showing.includes('screen')
      ? [{ ok: false, text: 'Viewers see your wide screen small, with bars.', fix: 'fill' }]
      : []),
    ...(playing && whole && !gameOpen
      ? [{ ok: false, text: 'No game is open yet, so viewers see your desktop.', fix: 'intro' }]
      : []),
    alone
      ? { ok: false, text: 'Windows cannot pick out the sound of your game.', fix: 'allSound' }
      : active.sound === 'app' && soundLevel
        ? {
            ok: true,
            text: !whole
              ? 'Viewers will hear only the app you share.'
              : gameOpen
                ? 'Viewers will hear only your game.'
                : 'Viewers will hear only your game, once it fills your screen.',
          }
        : active.sound && soundLevel
          ? { ok: true, text: 'Viewers will hear all sound from this PC, including notifications.' }
          : playing && !active.sound
            ? { ok: false, text: 'Viewers will not hear your game.', fix: 'sound' }
            : { ok: true, text: 'Sound from this PC is not shared.' },
  ]
}
