import { Copy, Radio } from 'lucide-react'

// Sign in once, and Vopicast fetches the key for each stream by itself.
export function TwitchAccount({ twitch, useKey }) {
  const { channel, code, error, signIn, cancel, signOut } = twitch
  if (channel)
    return (
      <div className="who large">
        <i>{channel.trim()[0]?.toUpperCase()}</i>
        <span>
          {channel}
          <small>Title and category are the ones set on Twitch.</small>
        </span>
        <button type="button" className="link" onClick={signOut}>
          Sign out
        </button>
      </div>
    )
  return (
    <div className="signIn">
      <span className={'orb' + (code ? ' waiting' : '')}>
        <Radio />
      </span>
      <h4>{code ? 'Confirm this code on Twitch' : 'Go live in one click'}</h4>
      {code && (
        <button
          type="button"
          className="code"
          title="Copy"
          aria-label={'Copy code ' + code}
          onClick={() => navigator.clipboard.writeText(code)}
        >
          {code}
          <Copy />
        </button>
      )}
      <p>
        {code
          ? 'Your browser is open on Twitch. Check that it shows the same code, then press Authorize.'
          : 'Sign in once. Vopicast gets your stream key for you, so there is nothing to copy.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {code ? (
        <button type="button" onClick={cancel}>
          Cancel sign-in
        </button>
      ) : (
        <>
          <button type="button" className="primary" onClick={signIn}>
            {error ? 'Try again' : 'Continue with Twitch'}
          </button>
          <button type="button" className="link" onClick={useKey}>
            Use a stream key instead
          </button>
        </>
      )}
    </div>
  )
}
