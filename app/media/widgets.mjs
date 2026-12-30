// Small things on the stream picture that people set up once: a goal, a countdown, the newest
// supporter and where else to find the channel.
export const places = [
  'Top left',
  'Top middle',
  'Top right',
  'Bottom left',
  'Bottom middle',
  'Bottom right',
]
export const MOST_LINKS = 5
export const widgetDefaults = {
  goalOn: false,
  goalText: 'Sub goal',
  goalNow: 0,
  goalEnd: 25,
  goalCounts: true,
  goalPlace: 'Bottom middle',
  timerOn: false,
  timerText: 'Starting in',
  timerMinutes: 10,
  // When it reaches zero, in the PC's time. 0 means it is not running.
  timerEnd: 0,
  timerPlace: 'Top middle',
  latestOn: false,
  latestWho: '',
  latestPlace: 'Bottom right',
  linksOn: false,
  links: [],
  linksPlace: 'Bottom right',
}
const whole = (value, low, high, usual) =>
  Number.isFinite(value) ? Math.round(Math.min(high, Math.max(low, value))) : usual
const words = (value, most, usual) => (typeof value === 'string' ? value.slice(0, most) : usual)

export function tidyWidgets(saved, now = Date.now()) {
  const usual = widgetDefaults
  const place = (key) => (places.includes(saved[key]) ? saved[key] : usual[key])
  const running = saved.timerEnd > now && saved.timerEnd < now + 86400000
  return {
    goalOn: saved.goalOn === true,
    goalText: words(saved.goalText, 30, usual.goalText),
    goalNow: whole(saved.goalNow, 0, 999999, 0),
    goalEnd: whole(saved.goalEnd, 1, 999999, usual.goalEnd),
    goalCounts: saved.goalCounts !== false,
    goalPlace: place('goalPlace'),
    timerOn: saved.timerOn === true,
    timerText: words(saved.timerText, 30, usual.timerText),
    timerMinutes: whole(saved.timerMinutes, 1, 600, usual.timerMinutes),
    timerEnd: running ? saved.timerEnd : 0,
    timerPlace: place('timerPlace'),
    latestOn: saved.latestOn === true,
    latestWho: words(saved.latestWho, 40, ''),
    latestPlace: place('latestPlace'),
    linksOn: saved.linksOn === true,
    links: tidyLinks(saved.links),
    linksPlace: place('linksPlace'),
  }
}
export const tidyLinks = (links) =>
  (Array.isArray(links) ? links : [])
    .filter((link) => typeof link === 'string')
    .map((link) => link.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, MOST_LINKS)

export function clock(ms) {
  const left = Math.max(0, Math.ceil(ms / 1000))
  const two = (n) => String(n).padStart(2, '0')
  const [h, m, s] = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
const LINK_TIME = 8000
export const linkAt = (links, now) => links[Math.floor(now / LINK_TIME) % links.length]
export const timerShows = (options, now = Date.now()) =>
  options.timerOn && options.timerEnd > 0 && now < options.timerEnd + 60000
// Whether the picture has to be drawn again and again even when nothing else moves.
export const widgetsMove = (options, now = Date.now()) =>
  timerShows(options, now) || (options.linksOn && options.links.length > 1)

// How many subs a Twitch alert brings. Cheers and raids are shown, but do not count.
export function subsIn({ kind, text }) {
  // People who renew were counted when they first subscribed.
  if (kind === 'sub') return /month/.test(text) ? 0 : 1
  if (kind !== 'gift') return 0
  return Number(/gifted ([\d,]+) sub/.exec(text)?.[1].replaceAll(',', '')) || 1
}
// What changes when a real alert arrives.
export function afterAlert(options, alert) {
  if (!['sub', 'gift', 'cheer', 'raid'].includes(alert.kind)) return {}
  return {
    latestWho: alert.title.slice(0, 40),
    ...(options.goalCounts ? { goalNow: Math.min(999999, options.goalNow + subsIn(alert)) } : {}),
  }
}
