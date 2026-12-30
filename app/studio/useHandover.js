import { useEffect, useRef } from 'react'
import { nativeName } from '../media/devices.mjs'
import { hidesRoom } from '../media/looks.mjs'
import { factsOf, pictureScene, windowsName } from '../media/handover.mjs'

// Keeps the broadcaster informed while live, so it can take over from one picture to the next.
export function useHandover({
  desktop,
  on,
  media,
  options,
  scene,
  active,
  volume,
  width,
  devices,
  ...more
}) {
  const { logo, version } = more
  const place = useRef({})
  const mic = media.current.mic
  // The microphone that is really open, not only the one that was asked for.
  const micName = () => {
    const [track] = mic?.helper?.raw?.getAudioTracks() ?? []
    return track ? windowsName(track.label) : (nativeName(options.micId, devices) ?? undefined)
  }
  const program = { ...options, scene }
  const tell = () =>
    desktop.handover(
      factsOf({
        media: media.current,
        options: program,
        active,
        volume,
        place: place.current,
        micName: micName(),
      }),
    )
  // Volumes and devices are cheap to pass on. The picture waits until someone stops changing it.
  const { mic: a, screen: b, music, ...look } = options
  const looks = JSON.stringify([look, scene, active, width, version])
  useEffect(() => {
    if (!on || !desktop?.handover) return
    let over = false
    const timer = setTimeout(async () => {
      const made = await pictureScene({
        width,
        media: media.current,
        options: program,
        logo,
      }).catch(() => null)
      if (over || !made) return
      place.current = made.place
      desktop.layers({ base: made.base, hole: made.hole })
      tell()
    }, 700)
    return () => {
      over = true
      clearTimeout(timer)
    }
  }, [on, desktop, looks, logo])
  // Hiding the room is passed on at once, so a crash in the next second cannot show it.
  const hidden = hidesRoom(options)
  const loud = JSON.stringify([volume('mic'), volume('screen'), active, options.duck, hidden])
  useEffect(() => {
    if (on && desktop?.handover) tell()
  }, [on, desktop, loud, mic])
}
