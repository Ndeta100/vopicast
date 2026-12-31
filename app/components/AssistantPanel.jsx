import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowDown, ArrowUp, Ellipsis, Sparkles, Square } from 'lucide-react'
import { suggestions } from '../studio/cards.mjs'
import { ActionCard, icons } from './ActionCard'
import { ConnectAssistant } from './ConnectAssistant'
import { StudioNow } from './StudioNow'
import { useFollow } from './useFollow'

const names = { chatgpt: 'ChatGPT', claude: 'Claude', openai: 'OpenAI', 'claude-app': 'Claude app' }
const pays = {
  chatgpt: 'Uses your ChatGPT plan',
  claude: 'Uses your Claude key',
  openai: 'Uses your OpenAI key',
  'claude-app': 'Chat there, it works here',
}

function Question({ question }) {
  return (
    <li className="question" role="group" aria-label="Your answer is needed">
      <p>{question.text}</p>
      <div className="row">
        <button onClick={() => question.answer(false)}>No</button>
        <button className="primary" onClick={() => question.answer(true)}>
          Yes
        </button>
      </div>
    </li>
  )
}

// Assistants sometimes mark words as **bold** even when asked not to.
const formatted = (text) =>
  text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))

// A line only draws again when it changes itself.
const Line = memo(function Line({ line, assistant }) {
  if (line.from === 'action') return <ActionCard line={line} studio={assistant.studio} />
  return (
    <li className={line.from}>
      {line.parts
        ? line.parts.map((part, i) => <span key={i}>{part}</span>)
        : line.from === 'assistant'
          ? formatted(line.text)
          : line.text}
      {line.retry && (
        <button className="link" onClick={() => assistant.ask(line.retry)}>
          Try again
        </button>
      )}
    </li>
  )
})

function Top({ provider, assistant, freeHands }) {
  // Pressing anything in the menu also closes it.
  const item = (label, run) => (
    <button popoverTarget="assistantMenu" popoverTargetAction="hide" onClick={run}>
      {label}
    </button>
  )
  return (
    <div className="talkTop">
      <Sparkles />
      <div>
        <h2>{names[provider]}</h2>
        <small>{pays[provider]}</small>
      </div>
      <button className="icon" aria-label="Assistant menu" popoverTarget="assistantMenu">
        <Ellipsis />
      </button>
      <div id="assistantMenu" className="menu" popover="auto">
        {provider !== 'claude-app' && item('New conversation', assistant.restart)}
        {provider === 'claude-app' && item('Open the install window', assistant.useClaudeApp)}
        {provider === 'chatgpt' && item('Manage usage', () => assistant.openPage('chatgpt'))}
        {item(freeHands ? 'Ask me before live changes' : 'Act without asking me', () =>
          assistant.studio().update({ freeHands: !freeHands }),
        )}
        {item('Disconnect', assistant.disconnect)}
      </div>
    </div>
  )
}

function Composer({ assistant, busy, prefill, live }) {
  const [text, setText] = useState('')
  const box = useRef(null)
  const start = (words) => {
    setText(words)
    box.current?.focus()
  }
  useEffect(() => {
    if (prefill) start(prefill.text)
  }, [prefill])
  const send = () => {
    if (!text.trim() || busy) return
    setText('')
    assistant.ask(text.trim())
  }
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <textarea
        ref={box}
        rows={1}
        aria-label="Ask the assistant"
        placeholder={live ? 'What should change?' : 'Say what you want'}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
          e.preventDefault()
          send()
        }}
      />
      {busy ? (
        <button type="button" className="icon" aria-label="Stop answering" onClick={assistant.stop}>
          <Square />
        </button>
      ) : (
        <button className="icon primary" aria-label="Send" disabled={!text.trim()}>
          <ArrowUp />
        </button>
      )}
    </form>
  )
}

// Only the studio facts it shows are passed in, so the rest of the studio can change without it.
export const AssistantPanel = memo(function AssistantPanel({
  assistant,
  available,
  freeHands,
  ...now
}) {
  const { provider, lines, busy, question, welcome, prefill } = useSyncExternalStore(
    assistant.subscribe,
    assistant.read,
    assistant.read,
  )
  const { list, away, toEnd } = useFollow([lines, busy, question])
  if (!available)
    return (
      <div className="panel welcome">
        <Sparkles />
        <p>The assistant works in the desktop app.</p>
      </div>
    )
  if (!provider) return <ConnectAssistant assistant={assistant} />
  const remote = provider === 'claude-app'
  const fresh = !lines.length && !welcome
  const choose = (text) =>
    text.endsWith(' ') ? assistant.suggest(text) : (toEnd(), assistant.ask(text))
  const ideas = remote
    ? null
    : suggestions(now).map(({ icon, text }) => {
        const Icon = icons[icon]
        return (
          <button key={text} disabled={busy} onClick={() => choose(text)}>
            <Icon />
            {text.trim() + (text.endsWith(' ') ? '…' : '')}
          </button>
        )
      })
  const working = busy && !question && !lines.at(-1)?.parts && lines.at(-1)?.state !== 'doing'
  return (
    <div className="panel talk assistantTalk">
      <Top {...{ provider, assistant, freeHands }} />
      <StudioNow {...now} />
      <div className="lines">
        <ul {...list} aria-label="Conversation" aria-live="polite">
          {welcome && (
            <li className="event">
              <b>You're using your ChatGPT plan</b>
              <p>Questions here count towards it. You can manage that in ChatGPT settings.</p>
              <button onClick={assistant.dismissWelcome}>Got it</button>
            </li>
          )}
          {remote && !lines.length && !question && (
            <li>
              <ol className="steps">
                <li>In the Claude app, press Install for Vopicast.</li>
                <li>Start a new chat there and say “Turn on my camera and mic in Vopicast”.</li>
                <li>Keep Vopicast open. What Claude changes shows up here.</li>
              </ol>
            </li>
          )}
          {fresh && !remote && (
            <li className="hello">
              <h3>{now.live ? 'You’re live. I can help.' : 'What should we set up?'}</h3>
              <p>
                {now.live
                  ? 'Say it, and I change it while you keep going.'
                  : 'Say it in your own words. I press the buttons.'}
              </p>
              <div className="ideas">{ideas}</div>
            </li>
          )}
          {lines.map((line) => (
            <Line key={line.key} line={line} assistant={assistant} />
          ))}
          {question && <Question question={question} />}
          {working && (
            <li className="thinking" aria-label="Working on it">
              <i />
              <i />
              <i />
            </li>
          )}
        </ul>
        {away && (
          <button className="icon latest" aria-label="Go to the newest" onClick={() => toEnd()}>
            <ArrowDown />
          </button>
        )}
      </div>
      {!fresh && !remote && <div className="ideas chips">{ideas.slice(0, 2)}</div>}
      {!remote && (
        <Composer assistant={assistant} busy={busy} prefill={prefill} live={!!now.live} />
      )}
    </div>
  )
})
