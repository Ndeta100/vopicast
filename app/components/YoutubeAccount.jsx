import { useRef, useState } from 'react'
import { ImagePlus, Pencil, Radio } from 'lucide-react'
import { Audience, Cover, clean } from './StreamDetails'

// In the Go live window: sign in once, then the title and who can watch are right here.
export function YoutubeAccount({ youtube, options, update, openDetails, openPage, useKey }) {
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const attempt = useRef(0)
  async function enter() {
    const mine = ++attempt.current
    setError('')
    setWaiting(true)
    const result = await youtube.signIn()
    // Cancelled, or started again.
    if (mine !== attempt.current) return
    setWaiting(false)
    if (!result.ok) setError(result.note)
  }
  if (youtube.channel)
    return (
      <div className="hero">
        <div>
          <button
            type="button"
            className="cover"
            aria-label={youtube.picture ? 'Change thumbnail' : 'Add a thumbnail'}
            onClick={openDetails}
          >
            <Cover picture={youtube.picture} title={options.streamTitle} />
            <span className={'badge' + (youtube.picture ? ' quiet' : '')}>
              <ImagePlus />
              {youtube.picture ? 'Change' : 'Add a thumbnail'}
            </span>
          </button>
          <div className="who">
            <i>{youtube.channel.trim()[0]?.toUpperCase()}</i>
            <span>{youtube.channel}</span>
            <button type="button" className="link" onClick={youtube.signOut}>
              Sign out
            </button>
          </div>
        </div>
        <div className="fields">
          <input
            aria-label="Title on YouTube"
            type="text"
            required
            pattern=".*\S.*"
            maxLength={100}
            placeholder="What are you streaming?"
            value={options.streamTitle}
            onChange={(e) => update({ streamTitle: clean(e.target.value) })}
            onKeyDown={(e) => {
              // Enter must never start a stream by accident.
              if (e.key === 'Enter') e.preventDefault()
            }}
          />
          <Audience value={options.streamFor} choose={(streamFor) => update({ streamFor })} />
          <button type="button" className="quiet" onClick={openDetails}>
            <Pencil />
            Description and more
          </button>
        </div>
      </div>
    )
  return (
    <div className="signIn">
      <span className={'orb' + (waiting ? ' waiting' : '')}>
        <Radio />
      </span>
      <h4>{waiting ? 'Finish in your browser' : 'Go live in one click'}</h4>
      <p>
        {waiting
          ? 'If Google shows an error such as “Access blocked”, it does not tell Vopicast. Close that tab and start again here.'
          : 'Sign in once. Vopicast sets up the stream for you, so there is no key to copy.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {waiting ? (
        <div className="row">
          <button type="button" onClick={enter}>
            Start again
          </button>
          <button
            type="button"
            onClick={() => {
              attempt.current++
              setWaiting(false)
              youtube.cancelSignIn()
            }}
          >
            Cancel sign-in
          </button>
        </div>
      ) : (
        <>
          <button type="button" className="primary" onClick={enter}>
            {error ? 'Try again' : 'Continue with YouTube'}
          </button>
          <button type="button" className="link" onClick={useKey}>
            Use a stream key instead
          </button>
        </>
      )}
      <small>
        Vopicast uses YouTube's services. See{' '}
        <button type="button" className="link" onClick={() => openPage('youtube-terms')}>
          YouTube's terms
        </button>{' '}
        and{' '}
        <button type="button" className="link" onClick={() => openPage('google-privacy')}>
          Google's privacy policy
        </button>
        .
      </small>
    </div>
  )
}
