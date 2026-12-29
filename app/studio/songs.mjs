export const MOST_SONGS = 40

// Songs and pictures are remembered by id and name. The files themselves are in the library.
export const tidyFiles = (list, most) =>
  (Array.isArray(list) ? list : [])
    .filter((item) => typeof item?.id === 'string' && /^[a-z0-9]{4,20}$/.test(item.id))
    .map(({ id, name }) => ({ id, name: String(name ?? '').slice(0, 80) }))
    .slice(0, most)
export const tidySongs = (list) => tidyFiles(list, MOST_SONGS)
// The next in the list, or any song that has not had its turn yet. `played` remembers the turns.
export function nextSong(songs, current, shuffle, played, random = Math.random) {
  if (!songs.length) return ''
  if (!shuffle) return songs[(songs.findIndex(({ id }) => id === current) + 1) % songs.length].id
  let left = songs.filter(({ id }) => !played.includes(id) && id !== current)
  if (!left.length) {
    played.length = 0
    left = songs.length > 1 ? songs.filter(({ id }) => id !== current) : songs
  }
  const { id } = left[Math.floor(random() * left.length)]
  played.push(id)
  return id
}

// Where to get music. What each one allows is in its own words on its page, checked in December 2026.
export const musicPlaces = [
  {
    id: 'streambeats',
    name: 'StreamBeats',
    note: 'Free. Its licence allows Twitch and YouTube, without credit.',
  },
  {
    id: 'audio-library',
    name: 'YouTube Audio Library',
    note: 'Free. Safe on YouTube. Not promised for other platforms.',
  },
]
