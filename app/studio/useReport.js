import { useEffect, useRef, useState } from 'react'
import { asText, createReport, readReport } from './report.mjs'

const KEY = 'vopicast-last-stream'
// A quick try does not need a window of its own. It can still be opened from the status bar.
const WORTH_SHOWING = 60

// Listens while live and tells afterwards how it went. Nothing leaves this PC.
export function useReport({ mixer, options, picture, muted, sourcesOn, card, say, show }) {
  const [last, setLast] = useState(null)
  const running = useRef(null)
  const latest = useRef({})
  latest.current = { options, picture, muted, card, say, show }
  useEffect(() => {
    try {
      setLast(readReport(localStorage.getItem(KEY)))
    } catch {}
  }, [])
  function keep(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {}
  }
  return {
    last,
    sample(facts) {
      const { options, picture, muted, card } = latest.current
      const active = sourcesOn.current
      const now = Date.now()
      running.current ??= createReport(now, picture)
      const mic = card ? '' : !active.mic ? 'off' : muted.mic ? 'muted' : 'on'
      running.current.sample({
        ...{ ...facts, now, mic, volume: options.mic },
        screen: !card && !!active.screen,
        db: mic === 'on' ? ((mixer.current?.peak('mic') || 0) - 1) * 60 : 0,
      })
      // A PC that switches off should not lose everything.
      const data = running.current.data()
      if (data.sent && data.sent % 30 === 0) keep(data)
    },
    end(failed) {
      const data = running.current?.finish(Date.now(), failed)
      running.current = null
      if (!data?.sent) return
      keep(data)
      setLast(data)
      if (data.sent >= WORTH_SHOWING) latest.current.show()
    },
    copy() {
      navigator.clipboard.writeText(asText(last)).then(
        () => latest.current.say('Report copied.'),
        () => latest.current.say('The report could not be copied.'),
      )
    },
  }
}
