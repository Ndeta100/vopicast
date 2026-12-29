import { useEffect, useRef, useState } from 'react'

const lost = { ok: false, note: 'Twitch is not answering. Try again.' }

// Continue with Twitch. The key stays in the desktop part of the app and is fetched for each stream.
export function useTwitch({ desktop, options, update }) {
  const service = desktop?.twitch
  const [ready, setReady] = useState(false)
  const [channel, setChannel] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const attempt = useRef(0)
  const latest = useRef(options)
  latest.current = options

  useEffect(() => {
    service?.status().then((now) => {
      setReady(!!now.ready)
      setChannel(now.channel || '')
    })
    return () => attempt.current++
  }, [service])

  async function signIn() {
    const mine = ++attempt.current
    setError('')
    const flow = await service.begin().catch(() => lost)
    if (mine !== attempt.current) return
    if (!flow.ok) return setError(flow.note)
    setCode(flow.code)
    async function look() {
      const now = await service.poll().catch(() => lost)
      if (mine !== attempt.current) return
      if (now.ok && !now.channel) return setTimeout(look, flow.interval * 1000)
      setCode('')
      if (!now.ok) return setError(now.note)
      setChannel(now.channel)
      // Their own chat, unless they already follow one.
      if (!latest.current.channel) update({ channel: now.login })
    }
    setTimeout(look, flow.interval * 1000)
  }
  function cancel() {
    attempt.current++
    setCode('')
    service.cancel()
  }
  return {
    ready,
    channel,
    code,
    error,
    signIn,
    cancel,
    async signOut() {
      await service.signOut().catch(() => {})
      setChannel('')
    },
    async prepare() {
      const result = await service.prepare().catch(() => lost)
      if (result.signedOut) setChannel('')
      return result
    },
  }
}
