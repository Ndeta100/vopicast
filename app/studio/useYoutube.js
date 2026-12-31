import { useEffect, useRef, useState } from 'react'
import { loadFile, saveFile } from '../media/library.mjs'
import { heightOf } from '../media/frame.mjs'
import { pictureFor } from '../media/pictures.mjs'
import { isCard, paint } from '../media/scene.mjs'
import { design, fromFile } from '../media/thumbnail.mjs'

const lost = { ok: false, note: 'YouTube is not answering. Try again.' }
const LOOK = 4000
const LATE = 75000

// The stream's page on YouTube: signing in, title, description, thumbnail and whether it is live.
export function useYoutube({
  desktop,
  options,
  update,
  canvas,
  media,
  active,
  scene,
  logo,
  outputs,
  say,
}) {
  const service = desktop?.youtube
  const [ready, setReady] = useState(false)
  const [channel, setChannel] = useState('')
  const [thumbnail, setThumbnail] = useState(null)
  const [picture, setPicture] = useState('')
  const [link, setLink] = useState('')
  const [late, setLate] = useState(false)
  const latest = useRef({})
  latest.current = { options, thumbnail, link }
  const stream = outputs.streams.find(({ platform }) => platform === 'youtube')
  const live = stream?.phase || ''
  const seen = !!stream?.seen
  const confirmSeen = () => outputs.confirmSeen(stream.slot)

  useEffect(() => {
    service?.status().then((now) => {
      setReady(!!now.ready)
      setChannel(now.channel || '')
    })
    loadFile('thumbnail')
      .then((file) => file && setThumbnail(file))
      .catch(() => {})
  }, [service])
  useEffect(() => {
    if (!thumbnail) return setPicture('')
    const address = URL.createObjectURL(thumbnail)
    setPicture(address)
    return () => URL.revokeObjectURL(address)
  }, [thumbnail])

  // YouTube starts the stream by itself. Look until it has, then stop asking.
  useEffect(() => {
    if (!link || live !== 'Sending' || seen) return
    let over = false,
      timer
    const began = Date.now()
    async function look() {
      const now = await service.live().catch(() => lost)
      if (over) return
      if (now.live) {
        confirmSeen()
        return
      }
      const waited = Date.now() - began
      if (waited > LATE) setLate(true)
      if (waited < 600000) timer = setTimeout(look, waited > LATE ? LOOK * 5 : LOOK)
    }
    timer = setTimeout(look, LOOK)
    return () => {
      over = true
      clearTimeout(timer)
    }
  }, [link, live, seen])
  const running = useRef(false)
  useEffect(() => {
    if (live) running.current = true
    else if (running.current) {
      running.current = false
      if (link) close()
    }
  }, [live])

  // YouTube's own chat page for the running stream. People without the link cannot see it.
  const [video] = link.match(/[\w-]{11}$/) ?? ['']
  function close() {
    setLink('')
    setLate(false)
    return service.finish().catch(() => {})
  }
  function copyLink() {
    navigator.clipboard.writeText(latest.current.link).then(
      () => say('Link copied.'),
      () => say('Your link: ' + latest.current.link),
    )
  }
  const details = async (changes = {}) => {
    const { options, thumbnail } = latest.current
    const all = { ...options, ...changes }
    const file = changes.thumbnail === undefined ? thumbnail : changes.thumbnail
    return {
      title: all.streamTitle,
      description: all.streamAbout,
      privacy: all.streamFor,
      kids: all.streamKids,
      thumbnail: file ? await file.arrayBuffer() : null,
    }
  }
  // One moment of a source, with the look, light and hidden room that viewers would see.
  function picturedBy(from) {
    if (from === 'stream') return isCard(scene) ? null : canvas.current
    if (!['screen', 'camera'].includes(from)) return pictureFor(from) ?? null
    if (!active[from]) return null
    const still = document.createElement('canvas')
    Object.assign(still, { width: 1280, height: heightOf(1280) })
    const { options } = latest.current
    paint(still.getContext('2d', { alpha: false }), media.current, {
      ...{ ...options, scene: from, tall: false, lower: false, d3d: false },
    })
    return still
  }
  function check(result) {
    if (result.signedOut) setChannel('')
    return result
  }

  return {
    ready,
    channel,
    picture,
    thumbnail,
    link,
    late,
    seen: !!link && live === 'Sending' && seen,
    chat: video && options.streamFor !== 'private' ? video : '',
    copyLink,
    // Saved here for the next stream, and sent to YouTube when one is running.
    async save(changes) {
      const { thumbnail: file, ...fields } = changes
      if (latest.current.link) {
        const { thumbnail: bytes, ...rest } = await details(changes)
        const result = await service
          .change({ ...rest, thumbnail: file ? bytes : null })
          .then(check)
          .catch(() => lost)
        if (!result.ok) return result
      }
      update(fields)
      if (file !== undefined) {
        setThumbnail(file)
        await saveFile('thumbnail', file).catch(() => {})
      }
      return { ok: true }
    },
    pickThumbnail: fromFile,
    // What a thumbnail can show at this moment. A title card has words of its own.
    shows: {
      stream: !isCard(scene),
      screen: !!active.screen,
      camera: !!active.camera,
    },
    // from is stream, screen, camera, the id of an own picture, or empty for the artwork alone.
    makeThumbnail: ({ text, colors, from = '', beside }) =>
      design({ text, colors, logo, beside, picture: picturedBy(from) }),
    async signIn() {
      const result = await service.signIn().catch(() => lost)
      if (result.ok) setChannel(result.channel)
      return result
    },
    cancelSignIn: () => service.cancelSignIn(),
    async signOut() {
      const result = await service.signOut().catch(() => lost)
      setChannel('')
      if (!result.ended) {
        say('Signed out here. To be sure, also remove Vopicast from your Google account.', {
          label: 'Open Google',
          run: () => desktop.platformPage('google-access'),
        })
      }
    },
    async prepare() {
      setLate(false)
      const result = check(await service.prepare(await details()).catch(() => lost))
      if (result.ok) setLink(result.link)
      return result
    },
    cancel: close,
  }
}
