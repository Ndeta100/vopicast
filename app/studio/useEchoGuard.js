import { useEffect, useRef } from 'react'

const PAUSE = 15000
const SOON = 180000
const REMIND = 60000

// When the mic hears the person's own stream it goes quiet for a moment and comes back by itself,
// because someone in a full-screen game may not see a message for half an hour. Only an echo that
// returns keeps it off, with a sound every minute until they act.
export function useEchoGuard({ on, audio, mixer, muted, setMuted, say }) {
  const state = useRef({ last: -Infinity, timer: 0 }).current
  const chime = () => audio().chime(false)
  const setMic = (value) => setMuted((now) => ({ ...now, mic: value }))
  useEffect(() => {
    if (!on) return
    audio().watchEcho(() => {
      const again = performance.now() - state.last < SOON
      state.last = performance.now()
      setMic(true)
      // Heard on this PC only, in case a game covers the window.
      chime()
      clearTimeout(state.timer)
      const back = { label: 'Turn mic back on', run: () => setMic(false) }
      if (again) {
        say(
          'Your mic keeps picking up your own stream, so it stays off. Mute the stream page.',
          back,
        )
        state.timer = setInterval(chime, REMIND)
      } else {
        say('Your mic was picking up your own stream. It is back in 15 seconds.', back)
        state.timer = setTimeout(() => {
          setMic(false)
          say('Your mic is back on. If you hear an echo, mute the stream page.')
        }, PAUSE)
      }
    })
    return () => {
      mixer.current?.watchEcho(null)
      clearTimeout(state.timer)
    }
  }, [on])
  // Once the mic is on again, muting it is the person's own choice and nothing may undo that.
  useEffect(() => {
    if (!muted) clearTimeout(state.timer)
  }, [muted])
}
