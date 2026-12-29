import { useEffect, useState } from 'react'
import { Check, ExternalLink, Link2 } from 'lucide-react'
import { platforms } from '../media/platforms.mjs'

// From the first picture to being seen. Signed in, Vopicast asks YouTube itself. Otherwise it asks
// the person, because it cannot know whether the platform is showing the stream. One at a time.
export function LiveCheck({ outputs, desktop, youtube }) {
  const [cheer, setCheer] = useState(false)
  useEffect(() => {
    setCheer(youtube.seen)
    if (!youtube.seen) return
    const timer = setTimeout(() => setCheer(false), 12000)
    return () => clearTimeout(timer)
  }, [youtube.seen])

  const waiting = outputs.streams.filter(({ phase, seen }) => phase === 'Sending' && !seen)
  const starting =
    youtube.link && !youtube.late && waiting.some(({ platform }) => platform === 'youtube')
  if (cheer || starting)
    return (
      <div className={'liveCheck' + (cheer ? ' cheer' : '')} role="status">
        <b>{cheer ? 'You’re live on YouTube' : 'YouTube is starting your stream'}</b>
        <ol className="journey" data-at={cheer ? 3 : 2}>
          <li>
            <i>
              <Check />
            </i>
            Picture sent
          </li>
          <li>
            <i>{cheer && <Check />}</i>
            {cheer ? 'YouTube is ready' : 'YouTube gets ready'}
          </li>
          <li>
            <i>{cheer && <Check />}</i>
            Live
          </li>
        </ol>
        {cheer ? (
          <div className="row">
            <button className="primary" onClick={youtube.copyLink}>
              <Link2 />
              Copy link
            </button>
            <button onClick={() => setCheer(false)}>Close</button>
          </div>
        ) : (
          <p>This usually takes less than a minute. You do not need to press anything.</p>
        )}
      </div>
    )
  if (!waiting.length) return null
  const [{ slot, platform }] = waiting
  const { name, confirm } = platforms[platform]
  return (
    <div className="liveCheck" role="status" key={platform}>
      <b>Your picture is on its way to {name}</b>
      <p>{confirm} It can take up to a minute to appear.</p>
      <div className="row">
        <button className="primary" onClick={() => desktop.platformPage(platform)}>
          <ExternalLink />
          Open {name}
        </button>
        <button onClick={() => outputs.confirmSeen(slot)}>Yes, I'm live</button>
      </div>
    </div>
  )
}
