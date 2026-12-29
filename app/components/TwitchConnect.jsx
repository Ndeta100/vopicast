import { useEffect, useState } from 'react'
export function TwitchConnect({ desktop, connected, setConnected }) {
  const [id, setId] = useState(() => {
    try {
      return localStorage.getItem('twitchClient') || ''
    } catch {
      return ''
    }
  })
  const [flow, setFlow] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!flow) return
    let disposed = false,
      timer
    const poll = async () => {
      try {
        const login = await desktop.twitchPoll()
        if (disposed) return
        if (login) {
          setConnected(login)
          setFlow(null)
        } else timer = setTimeout(poll, flow.interval * 1000)
      } catch {
        if (!disposed) {
          setFlow(null)
          setError('Authorization expired or declined. Try connecting again.')
        }
      }
    }
    timer = setTimeout(poll, flow.interval * 1000)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [flow, desktop, setConnected])
  if (connected)
    return (
      <div className="row">
        Twitch · {connected}
        <button
          type="button"
          onClick={async () => {
            await desktop.disconnect()
            setConnected('')
          }}
        >
          Disconnect
        </button>
      </div>
    )
  if (flow)
    return (
      <p>
        Enter <b>{flow.code}</b> on Twitch in your browser. Waiting for approval…
      </p>
    )
  return (
    <div>
      <label>
        Public client ID
        <input
          type="text"
          autoComplete="off"
          value={id}
          onChange={(e) => setId(e.target.value.trim())}
        />
      </label>
      <p>
        Use a public application from the Twitch developer console. Never paste a client secret.
      </p>
      <button
        type="button"
        disabled={!id}
        onClick={async () => {
          setError('')
          try {
            setFlow(await desktop.twitchBegin(id))
            localStorage.setItem('twitchClient', id)
          } catch {
            setError('Could not open Twitch. Check your public client ID and network.')
          }
        }}
      >
        Connect Twitch
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
