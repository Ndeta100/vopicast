import { memo, useState } from 'react'
import { BellRing, ExternalLink, MessageSquare } from 'lucide-react'
import { channelName } from '../chat/twitch.mjs'
import { chatPage, videoOf } from '../chat/youtube.mjs'
import { Segments } from './Segments'
import { useFollow } from './useFollow'

const status = {
  joining: 'Connecting…',
  retry: 'Connection lost. Trying again…',
  missing: 'No Twitch channel has this name.',
}

function Connect({ update, setVideo, youtube }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  return (
    <form
      className="panel welcome"
      onSubmit={(e) => {
        e.preventDefault()
        const video = videoOf(name)
        if (video) return setVideo(video)
        const channel = channelName(name)
        if (!channel) return setError('Type a Twitch channel name or paste a YouTube stream link.')
        update({ channel })
      }}
    >
      <MessageSquare />
      <h2>See your chat here</h2>
      <p>Type your Twitch channel name, or paste the link of your YouTube stream.</p>
      <input
        aria-label="Twitch channel"
        placeholder="Channel name or YouTube link"
        spellCheck="false"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          setError('')
        }}
      />
      {error && <p role="alert">{error}</p>}
      <button className="primary">Show chat</button>
      <small>
        {youtube.channel
          ? 'Your YouTube chat opens here by itself when you go live.'
          : 'New Twitch subs, gifts, cheers and raids also appear as alerts on your stream.'}
      </small>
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

function TwitchChat({ chat, options, update }) {
  const { list } = useFollow([chat.feed])
  return (
    <>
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
    </>
  )
}

// YouTube's own page, in a closed-off frame. It only exists while someone looks at it.
function YoutubeChat({ video, own, dark, reading, desktop, close }) {
  return (
    <>
      <div className="line">
        <h2>YouTube</h2>
        {!own && (
          <button className="link" onClick={close}>
            Change
          </button>
        )}
      </div>
      <div className="frame">
        {reading && <webview src={chatPage(video, dark)} partition="youtube-chat" />}
      </div>
      <button onClick={() => desktop.openChat(video)}>
        <ExternalLink />
        Reply in your browser
      </button>
    </>
  )
}

export function ChatPanel({ chat, options, update, youtube, desktop, reading }) {
  const [pasted, setPasted] = useState('')
  const [shown, setShown] = useState('')
  const video = desktop ? youtube.chat || pasted : ''
  if (!options.channel && !video) return <Connect {...{ update, youtube }} setVideo={setPasted} />
  const both = !!options.channel && !!video
  const now = both ? shown || 'youtube' : video ? 'youtube' : 'twitch'
  return (
    <div className="panel talk">
      {both && (
        <Segments
          label="Which chat"
          items={[
            { id: 'youtube', name: 'YouTube' },
            { id: 'twitch', name: 'Twitch' },
          ]}
          value={now}
          choose={setShown}
        />
      )}
      {now === 'youtube' ? (
        <YoutubeChat
          {...{ video, desktop, reading }}
          key={video}
          own={!!youtube.chat}
          dark={options.appearance === 'night'}
          close={() => setPasted('')}
        />
      ) : (
        <TwitchChat {...{ chat, options, update }} />
      )}
    </div>
  )
}
