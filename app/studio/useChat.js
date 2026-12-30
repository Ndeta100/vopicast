import { useEffect, useRef, useState } from 'react'
import { connectChat } from '../chat/twitch.mjs'
import { ALERT_LIFE, CHAT_SLOTS } from '../media/overlay.mjs'
import { afterAlert } from '../media/widgets.mjs'

const KEEP = 150
const demo = [
  { kind: 'sub', title: 'Alex', text: 'just subscribed' },
  { kind: 'raid', title: 'Sam', text: 'is raiding with 42 viewers' },
  { kind: 'cheer', title: 'Kim', text: 'cheered 100 bits' },
]

// Twitch chat for the side panel, and the messages and alerts drawn on the stream.
export function useChat({ options, update, overlay, chime, reading }) {
  const [state, setState] = useState('off')
  const [feed, setFeed] = useState([])
  const [unread, setUnread] = useState(0)
  const [alerting, setAlerting] = useState(false)
  const queue = useRef([])
  const timer = useRef(null)
  const tests = useRef(0)
  const latest = useRef({})
  latest.current = { options, reading, chime }

  function next() {
    const alert = queue.current.shift()
    overlay.current.alert = alert ? { ...alert, at: performance.now() } : null
    setAlerting(!!alert)
    if (alert && latest.current.options.alertsOnStream) latest.current.chime()
    timer.current = alert ? setTimeout(next, ALERT_LIFE + 300) : null
  }
  function announce(alert) {
    // A long line of old alerts is worse than missing a few.
    if (queue.current.length < 12) queue.current.push(alert)
    if (!timer.current) next()
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    const { channel } = options
    setFeed([])
    setUnread(0)
    overlay.current.messages = []
    if (!channel) return setState('off')
    // Busy chats send hundreds of lines a second. Update the window a few times a second.
    let waiting = [],
      serial = 0
    const add = (entry) => waiting.push({ ...entry, key: ++serial })
    const flush = setInterval(() => {
      if (!waiting.length) return
      const fresh = waiting
      waiting = []
      setFeed((prev) => [...prev, ...fresh].slice(-KEEP))
      const lines = fresh.filter((entry) => !entry.alert)
      overlay.current.messages = [...overlay.current.messages, ...lines].slice(-CHAT_SLOTS)
      if (!latest.current.reading) setUnread((n) => n + fresh.length)
    }, 250)
    const close = connectChat({
      channel,
      onState: setState,
      onMessage(message) {
        add(message)
      },
      onAlert(alert) {
        add({ alert })
        update((prev) => afterAlert(prev, alert))
        announce(alert)
      },
      // Removed by a moderator, so it must leave the stream as well.
      onRemove(match) {
        waiting = waiting.filter((entry) => entry.alert || !match(entry))
        setFeed((prev) => prev.filter((entry) => entry.alert || !match(entry)))
        overlay.current.messages = overlay.current.messages.filter((entry) => !match(entry))
      },
    })
    return () => {
      clearInterval(flush)
      close()
    }
  }, [options.channel])
  useEffect(() => {
    if (reading) setUnread(0)
  }, [reading, feed])

  const moving = (options.chatOnStream && state === 'on') || (options.alertsOnStream && alerting)
  overlay.current.moving = moving
  return {
    state,
    feed,
    unread,
    moving,
    test: () => announce(demo[tests.current++ % demo.length]),
  }
}
