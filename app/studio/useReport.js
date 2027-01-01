import { useEffect, useRef, useState } from 'react'
import { asText, createReport, liveTips, readReport } from './report.mjs'

const KEY = 'vopicast-last-stream'
// A quick try does not need a window of its own. It can still be opened from the status bar.
const WORTH_SHOWING = 60
// How often to look at how busy the PC is, in seconds.
const LOOK = 10

// Listens while live and tells afterwards how it went. Nothing leaves this PC.
export function useReport({ desktop, ...props }) {
  const [last, setLast] = useState(null)
  const running = useRef(null)
  const seconds = useRef(0)
  const latest = useRef({})
  latest.current = props
  const { mixer, sourcesOn } = props
  const told = useRef(new Set())
  const usage = useRef(null)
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
      const { options, picture, muted, card, say, update } = latest.current
      const active = sourcesOn.current
      const now = Date.now()
      if (!running.current) {
        running.current = createReport(now, picture)
        told.current.clear()
      }
      const mic = card ? '' : !active.mic ? 'off' : muted.mic ? 'muted' : 'on'
      running.current.sample({
        ...{ ...facts, now, mic, volume: options.mic },
        screen: !card && !!active.screen,
        db: mic === 'on' ? ((mixer.current?.peak('mic') || 0) - 1) * 60 : 0,
        clipped: mic === 'on' && !!mixer.current?.clips(),
        game: card || !active.sound ? '' : muted.screen ? 'muted' : 'on',
        gameDb: ((mixer.current?.peak('screen') || 0) - 1) * 60,
        gameVolume: options.screen,
        loudness: mixer.current?.loudness(),
        usage: usage.current,
      })
      usage.current = null
      if (seconds.current++ % LOOK === 0)
        desktop
          ?.usage?.()
          .then((now) => (usage.current = now))
          .catch(() => {})
      // A PC that switches off should not lose everything.
      const data = running.current.data()
      const tip = liveTips(data).find(({ id }) => !told.current.has(id))
      if (tip && !card) {
        told.current.add(tip.id)
        say(tip.text, tip.fix ? { label: tip.label, run: () => update(tip.fix) } : null)
      }
      if (data.sent && data.sent % 30 === 0) keep(data)
    },
    // The window broke during a stream and started again. The report goes on where it was saved
    // last. Without a hold, the stream ended with the window.
    broke(hold) {
      let data = null
      try {
        data = readReport(localStorage.getItem(KEY))
      } catch {}
      if (!data?.running) return
      const report = createReport(Date.now(), latest.current.picture, data)
      report.broke(hold ? (hold.until ? 'standby' : 'on') : 'ended')
      if (hold) running.current = report
      else setLast(report.finish(data.ended, 'Vopicast had a problem and started again.'))
      keep(data)
    },
    // The PC switched off, or Vopicast was closed, before the last report was finished.
    unfinished() {
      let data = null
      try {
        data = readReport(localStorage.getItem(KEY))
      } catch {}
      if (!data?.running || running.current) return
      const report = createReport(Date.now(), latest.current.picture, data)
      setLast(report.finish(data.ended, 'Vopicast or your PC closed before the stream ended.'))
      keep(data)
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
