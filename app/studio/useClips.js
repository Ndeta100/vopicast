import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { chunks } from '../media/clip.mjs'
import { join } from '../media/flv.mjs'
import { cameraBox } from '../media/scene.mjs'

// Saves the last seconds, so nobody has to know beforehand that something good will happen.
export function useClips({ desktop, options, picture, active, scene, outputs, audio, say, show }) {
  const service = desktop?.clips
  const [list, setList] = useState([])
  const [state, setState] = useState('off')
  const [saving, setSaving] = useState(false)
  const [tries, setTries] = useState(0)
  const held = useRef(null)
  const busy = useRef(false)
  const latest = useRef({})
  latest.current = { options, active, scene, picture }
  const on = !!service && options.clips && !!(outputs.phase || active.screen)
  const { width, fps } = picture

  const refresh = () =>
    service
      ?.list()
      .then(setList)
      .catch(() => {})
  useEffect(() => {
    if (!service) return
    refresh()
    const forget = [
      service.onChanged(refresh),
      service.onFailed(() => say('The upright copy could not be made. Your clip is safe.')),
    ]
    return () => forget.forEach((fn) => fn())
  }, [service])

  // Before the picture changes size, so the encoder never sees two sizes.
  useLayoutEffect(() => {
    if (!on) return setState('off')
    let over = false,
      timer
    outputs
      .remember(options.clipSeconds, () => {
        held.current = null
        setState('off')
        // The graphics driver may have restarted. Look again in a moment.
        timer = setTimeout(() => setTries((n) => n + 1), 5000)
      })
      .catch(() => null)
      .then((memory) => {
        if (over) return memory?.detach()
        held.current = memory
        setState(memory ? 'on' : 'unable')
      })
    return () => {
      over = true
      clearTimeout(timer)
      held.current?.detach()
      held.current = null
    }
  }, [on, options.clipSeconds, options.encoder, width, fps, tries])

  async function save() {
    const { options, active, scene, picture } = latest.current
    if (busy.current) return false
    if (!held.current) {
      say(
        !options.clips
          ? 'Clips are switched off. Turn them on under Clips.'
          : state === 'unable'
            ? 'Clips need a graphics card that can encode video.'
            : 'Share your screen or start streaming first. Then a clip can be saved at any time.',
      )
      return false
    }
    const clip = held.current.buffer.take()
    if (!clip) {
      say('There is nothing to save yet. Try again in a few seconds.')
      return false
    }
    busy.current = true
    setSaving(true)
    try {
      for (const group of chunks(clip.parts))
        if (!(await service.add(join(group).buffer))) throw Error()
      const result = await service.save({
        seconds: clip.seconds,
        tall: options.tall,
        quality: picture.quality,
        camera: cameraBox(options, scene, active),
        upright: options.clipUpright,
      })
      if (!result.ok) throw Error()
      // Heard by the person even inside a full-screen game.
      audio().chime(false)
      say(`Saved the last ${Math.round(clip.seconds)} seconds.`, {
        label: 'Show my clips',
        run: show,
      })
      return true
    } catch {
      say('The clip could not be saved. Check the free space on your PC.')
      return false
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  return {
    available: !!service,
    list,
    state,
    saving,
    save,
    play: (name) => service.play(name),
    open: (name) => service.show(name),
    upright: (name) => service.upright(name),
    remove: (name) => service.remove(name).catch(() => say('That clip is in use. Close it first.')),
  }
}
