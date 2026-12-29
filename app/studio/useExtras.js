import { useEffect, useRef, useState } from 'react'
import { loadFile, saveFile } from '../media/library.mjs'
import { isCard } from '../media/scene.mjs'

const LOGO_PIXELS = 900

// Large photos are reduced once, so drawing the logo stays free of cost.
async function readLogo(file) {
  const picture = new Image()
  try {
    // decode() waits for the screen to refresh, which a minimized window hardly ever does.
    await new Promise((resolve, reject) => {
      picture.onload = resolve
      picture.onerror = reject
      picture.src = URL.createObjectURL(file)
    })
    // Some SVG files have no size of their own.
    const width = picture.naturalWidth || 512,
      height = picture.naturalHeight || 512
    const scale = Math.min(1, LOGO_PIXELS / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(picture.src)
  }
}

// Your logo on every scene and your music on the title cards.
export function useExtras({ options, update, overlay, audio, mixer, scene, phase, say }) {
  const [logo, setLogo] = useState(null)
  const [song, setSong] = useState(null)
  const [listening, setListening] = useState(false)
  const player = useRef(null)
  overlay.current.logo = logo

  useEffect(() => {
    loadFile('logo')
      .then(async (file) => file && setLogo(await readLogo(file)))
      .catch(() => {})
    loadFile('music')
      .then((file) => file && setSong(file))
      .catch(() => {})
  }, [])

  async function chooseLogo(file) {
    try {
      setLogo(await readLogo(file))
      update({ logoOn: true })
      await saveFile('logo', file).catch(() => say('The logo works now but could not be saved.'))
    } catch {
      say('Could not open that picture. Try a PNG or JPG.')
    }
  }
  async function chooseMusic(file) {
    const test = new Audio()
    const address = URL.createObjectURL(file)
    const plays = await new Promise((resolve) => {
      test.onloadedmetadata = () => resolve(true)
      test.onerror = () => resolve(false)
      test.src = address
    })
    URL.revokeObjectURL(address)
    if (!plays) return say('Could not play that file. Try an MP3.')
    setSong(file)
    update({ musicOn: true, musicName: file.name.replace(/\.[^.]+$/, '') })
    await saveFile('music', file).catch(() => say('The music works now but could not be saved.'))
  }

  useEffect(() => {
    if (!song) return
    const element = (player.current ??= new Audio())
    element.loop = true
    const address = URL.createObjectURL(song)
    element.src = address
    return () => {
      element.pause()
      URL.revokeObjectURL(address)
    }
  }, [song])
  useEffect(() => {
    if (!options.musicOn || phase) setListening(false)
  }, [options.musicOn, phase])

  const ready = !!song && options.musicOn
  const playing = ready && (phase ? isCard(scene) : listening)
  useEffect(() => {
    const element = player.current
    if (!element) return
    if (playing) {
      audio().playMusic(element, true, options.music)
      element.play().catch(() => say('The music could not play.'))
      return
    }
    mixer.current?.playMusic(element, false, options.music)
    // Let it fade before stopping.
    const timer = setTimeout(() => element.pause(), 1600)
    return () => clearTimeout(timer)
  }, [playing, song])
  useEffect(() => {
    if (playing) mixer.current?.playMusic(player.current, true, options.music)
  }, [options.music])

  return {
    logo,
    hasMusic: !!song,
    playing,
    listening,
    listen: () => setListening(!listening),
    chooseLogo,
    chooseMusic,
  }
}
