import { memo, useState } from 'react'
import { BellRing, MessageSquare } from 'lucide-react'
import { channelName } from '../chat/twitch.mjs'
import { useFollow } from './useFollow'

const status = {
  joining: 'Connecting…',
  retry: 'Connection lost. Trying again…',
  missing: 'No Twitch channel has this name.',
}

function Connect({ update }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  return (
    <form
      className="panel welcome"
      onSubmit={(e) => {
        e.preventDefault()
        const channel = channelName(name)
        if (!channel) return setError('Type a channel name, such as vopicast.')
        update({ channel })
      }}
    >
      <MessageSquare />
      <h2>See your chat here</h2>
      <p>Type your Twitch channel name. No sign-in needed.</p>
      <input
        aria-label="Twitch channel"
        placeholder="Your channel name"
        spellCheck="false"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          setError('')
        }}
      />
      {error && <p role="alert">{error}</p>}
      <button className="primary">Show chat</button>
      <small>New subs, gifts, cheers and raids also appear as alerts on your stream.</small>
    </form>
  )
}

// A line never changes, so a busy chat only draws the new ones.
const Line = memo(({ entry }) =>
  entry.alert ? (
    <li className="event">
      <b>{entry.alert.title}</b> {entry.alert.text}
    </li>
  ) : (
    <li>
      <b>{entry.name}</b> {entry.text}
    </li>
  ),
)

export function ChatPanel({ chat, options, update }) {
  const { list } = useFollow([chat.feed])
  if (!options.channel) return <Connect update={update} />
  return (
    <div className="panel talk">
      <div className="line">
        <h2 title={options.channel}>{options.channel}</h2>
        <button className="link" onClick={() => update({ channel: '' })}>
          Change
        </button>
      </div>
      <ul {...list} aria-label="Chat messages">
        {chat.feed.map((entry) => (
          <Line key={entry.key} entry={entry} />
        ))}
        {(status[chat.state] || !chat.feed.length) && (
          <li className="note">{status[chat.state] || 'Connected. New messages appear here.'}</li>
        )}
      </ul>
      <label>
        <input
          type="checkbox"
          checked={options.chatOnStream}
          onChange={(e) => update({ chatOnStream: e.target.checked })}
        />
        Show chat on stream
      </label>
      <div className="line">
        <label>
          <input
            type="checkbox"
            checked={options.alertsOnStream}
            onChange={(e) => update({ alertsOnStream: e.target.checked })}
          />
          Show alerts on stream
        </label>
        <button disabled={!options.alertsOnStream} onClick={chat.test}>
          <BellRing />
          Test
        </button>
      </div>
    </div>
  )
}
