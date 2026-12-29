import { useState } from 'react'
import { Sparkles } from 'lucide-react'

const names = { claude: 'Claude', openai: 'OpenAI' }

function KeyForm({ connect, openPage, busy }) {
  const [provider, setProvider] = useState('claude')
  return (
    <form
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        connect(provider, e.target.elements.key.value.trim())
      }}
    >
      <div className="row" role="group" aria-label="Key provider">
        {Object.entries(names).map(([id, name]) => (
          <button
            type="button"
            key={id}
            aria-pressed={provider === id}
            onClick={() => setProvider(id)}
          >
            {name}
          </button>
        ))}
      </div>
      <input
        name="key"
        type="password"
        required
        aria-label={names[provider] + ' key'}
        placeholder={'Paste your ' + names[provider] + ' key'}
        onChange={(e) => {
          // The start of a key says which company made it.
          if (/^sk-ant-/.test(e.target.value)) setProvider('claude')
          else if (/^sk-/.test(e.target.value)) setProvider('openai')
        }}
      />
      <button className="primary" disabled={!!busy}>
        {busy === 'key' ? 'Checking…' : 'Connect'}
      </button>
      <button type="button" className="link" onClick={() => openPage(provider)}>
        Get a {names[provider]} key
      </button>
      <small>{names[provider]} charges your account a small amount for each question.</small>
    </form>
  )
}

// First choice: the plan someone already pays for. Keys are there for everyone else.
export function ConnectAssistant({ assistant }) {
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState(null)
  const [keys, setKeys] = useState(false)
  async function attempt(kind, action) {
    setBusy(kind)
    setProblem(null)
    const result = await action()
    setBusy('')
    if (!result.ok) setProblem(result)
  }
  return (
    <div className="panel welcome">
      <Sparkles />
      <h2>Just ask</h2>
      <p>Say what you want, and it gets set up. Use the plan you already have:</p>
      {busy === 'chatgpt' ? (
        <>
          <p role="status">Finish signing in with your browser.</p>
          <button onClick={assistant.cancelSignIn}>Cancel</button>
        </>
      ) : (
        <>
          <button
            className="chatgpt"
            disabled={!!busy}
            onClick={() => attempt('chatgpt', assistant.signIn)}
          >
            Continue with ChatGPT
          </button>
          <small>Chat right here.</small>
          <button disabled={!!busy} onClick={() => attempt('claude', assistant.useClaudeApp)}>
            Connect my Claude app
          </button>
          <small>Chat in the Claude app, and it controls Vopicast.</small>
        </>
      )}
      {problem && <p role="alert">{problem.note}</p>}
      {problem?.missing && (
        <button className="link" onClick={() => assistant.openPage('claude-app')}>
          Get the Claude app
        </button>
      )}
      <button className="link" aria-expanded={keys} onClick={() => setKeys(!keys)}>
        Use an API key instead
      </button>
      {keys && (
        <KeyForm
          busy={busy}
          openPage={assistant.openPage}
          connect={(id, key) => attempt('key', () => assistant.connect(id, key))}
        />
      )}
      <small>
        It sees what you type and your studio settings, never your picture, sound, chat or stream
        key.
      </small>
    </div>
  )
}
