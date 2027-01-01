import { useEffect, useRef, useState } from 'react'
import { createCloseup, point } from '../media/closeup.mjs'

// Zoom to read: shows viewers the part of the shared screen around the mouse.
export function useCloseup({ desktop, active, media, say }) {
  const closeup = useRef(null)
  closeup.current ??= createCloseup()
  const [on, setOn] = useState(false)
  const sharing = !!active.screen
  closeup.current.on = on && sharing
  useEffect(() => {
    if (!sharing) setOn(false)
  }, [sharing])
  useEffect(() => {
    if (!on || !desktop?.onPointer) return
    const forget = desktop.onPointer((mouse) => point(closeup.current, mouse))
    desktop.followPointer(true)
    return () => {
      forget()
      desktop.followPointer(false)
    }
  }, [on, desktop])
  return {
    on,
    closeup: closeup.current,
    toggle() {
      if (!sharing) return say('Share your screen first, then zoom in.')
      // Windows only tells where the mouse is on a whole screen.
      if (!on && !media.current.screen?.whole) {
        point(closeup.current, null)
        say('Zoomed in on the middle. Share your whole screen to let it follow your mouse.')
      }
      setOn(!on)
    },
  }
}
