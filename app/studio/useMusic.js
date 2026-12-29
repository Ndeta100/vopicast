import { useEffect, useRef, useState } from 'react'
import { loadFile, removeFile, saveFile } from '../media/library.mjs'
import { isCard } from '../media/scene.mjs'
import { MOST_SONGS, nextSong } from './songs.mjs'

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

async function plays(file) {
  const test = new Audio()
  const address = URL.createObjectURL(file)
  const good = await new Promise((resolve) => {
    test.onloadedmetadata = () => resolve(true)
    test.onerror = () => resolve(false)
    test.src = address
  })
  URL.revokeObjectURL(address)
  return good
}

// A list of songs that plays by itself on the title cards, and quietly during the game if wanted.
export function useMusic({ options, update, audio, mixer, scene, phase, fromSpeakers, say }) {
  const { songs } = options
  const [current, setCurrent] = useState('')
  const [listening, setListening] = useState(false)
  const player = useRef(null)
  const played = useRef([])
  const latest = useRef({})
  latest.current = { options, current }

  // Until version 0.2 there was one song.
  useEffect(() => {
    if (!options.musicName || songs.length) return
    loadFile('music')
      .then(async (file) => {
        if (!file) return update({ musicName: '', musicOn: false })
        const id = newId()
        await saveFile('song-' + id, file)
        update({ songs: [{ id, name: options.musicName }], musicName: '' })
        await removeFile('music')
      })
      .catch(() => {})
  }, [])

  async function add(files) {
    const room = MOST_SONGS - songs.length
    const added = [],
      failed = []
    for (const file of [...files].slice(0, room)) {
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 80)
      const id = newId()
      const kept =
        (await plays(file)) &&
        (await saveFile('song-' + id, file).then(
          () => true,
          () => false,
        ))
      if (kept) added.push({ id, name })
      else failed.push(name)
    }
    if (added.length) update({ songs: [...latest.current.options.songs, ...added], musicOn: true })
    if (files.length > room) say(`There is room for ${MOST_SONGS} songs.`)
    else if (failed.length) say(`Could not add ${failed.join(', ')}. Try an MP3.`)
  }
  function remove(id) {
    const left = songs.filter((song) => song.id !== id)
    if (current === id) skip(left)
    update({ songs: left, ...(left.length ? {} : { musicOn: false }) })
    removeFile('song-' + id).catch(() => {})
  }
  function skip(list = latest.current.options.songs) {
    const { options, current } = latest.current
    const id = nextSong(list, current, options.musicShuffle, played.current)
    if (id === current) {
      // One song starts again by itself.
      if (player.current) player.current.currentTime = 0
      player.current?.play().catch(() => {})
    } else setCurrent(id)
  }

  const card = isCard(scene)
  const on = !!songs.length && options.musicOn
  const playing = on && (phase ? card || options.musicInGame : listening)
  const level = phase && !card ? options.musicQuiet : options.music
  // Shared PC sound already carries it to viewers during a game. Sending it twice would echo.
  const toStream = !!phase && (card || !fromSpeakers)

  useEffect(() => {
    if (!on || phase) setListening(false)
  }, [on, phase])
  useEffect(() => {
    if (playing && !songs.some(({ id }) => id === current)) skip()
  }, [playing, songs, current])
  useEffect(() => {
    if (!current) return
    const element = (player.current ??= new Audio())
    let address,
      over = false
    element.onended = () => skip()
    loadFile('song-' + current)
      .catch(() => null)
      .then((file) => {
        if (over) return
        if (!file) return say('A song could not be opened. Remove it and add it again.')
        address = URL.createObjectURL(file)
        element.src = address
        if (latest.current.playing) element.play().catch(() => {})
      })
    return () => {
      over = true
      element.pause()
      if (address) URL.revokeObjectURL(address)
    }
  }, [current])
  latest.current.playing = playing
  useEffect(() => {
    const element = player.current
    if (!element) return
    if (playing) {
      audio().playMusic(element, true, level, toStream)
      if (element.src) element.play().catch(() => {})
      return
    }
    mixer.current?.playMusic(element, false, level, toStream)
    // Let it fade before stopping.
    const timer = setTimeout(() => element.pause(), 1600)
    return () => clearTimeout(timer)
  }, [playing, !!current, level, toStream])

  return {
    songs,
    playing,
    name: playing ? songs.find(({ id }) => id === current)?.name : '',
    current,
    listening,
    listen(id) {
      if (id && id !== current) setCurrent(id)
      setListening(id && id !== current ? true : !listening)
    },
    skip: () => skip(),
    add,
    remove,
  }
}
