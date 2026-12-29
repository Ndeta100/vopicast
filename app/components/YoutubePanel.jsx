import { Link2, Pencil } from 'lucide-react'
import { StreamCard } from './StreamDetails'

// The stream's YouTube page, in reach before and during a stream.
export function YoutubePanel({ youtube, options, openDetails, seen }) {
  if (!youtube.channel) return null
  return (
    <div className="panel">
      <div className="line">
        <h2>YouTube</h2>
        {youtube.link && (
          <button className="link" onClick={youtube.copyLink}>
            <Link2 />
            Copy link
          </button>
        )}
      </div>
      <StreamCard
        youtube={youtube}
        title={options.streamTitle}
        audience={options.streamFor}
        live={!!youtube.link && seen}
      />
      <button aria-label="Edit YouTube details" onClick={openDetails}>
        <Pencil />
        Edit details
      </button>
    </div>
  )
}
