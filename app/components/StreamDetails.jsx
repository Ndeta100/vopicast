import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Globe, ImagePlus, Link2, Lock, Sparkles, X } from 'lucide-react'
import { palettes } from '../media/slates.mjs'
import { audiences } from '../studio/options.mjs'
import { PictureLibrary } from './PictureLibrary'
import { Segments } from './Segments'

const icons = { public: Globe, unlisted: Link2, private: Lock }
// YouTube does not accept these two.
export const clean = (text) => text.replace(/[<>]/g, '')

// The thumbnail, or the title on the app's colours until there is one.
export function Cover({ picture, title }) {
  if (picture) return <img src={picture} alt="Thumbnail" />
  return <span className="art">{title || 'Your stream'}</span>
}

export function Audience({ value, choose, disabled }) {
  return (
    <div className="audience">
      <Segments
        label="Who can watch"
        items={Object.entries(audiences).map(([id, { name, hint }]) => ({ id, name, hint }))}
        {...{ value, choose, disabled }}
      />
      <small key={value}>
        {disabled
          ? 'To change who can watch during a stream, use YouTube Studio.'
          : audiences[value].hint}
      </small>
    </div>
  )
}

// How the stream will look on YouTube.
export function StreamCard({ youtube, title, audience, picture = youtube.picture, live, large }) {
  const Icon = icons[audience]
  return (
    <div className={'streamCard' + (large ? ' large' : '')}>
      <div className="thumb">
        <Cover {...{ picture, title }} />
        {live && <em>LIVE</em>}
      </div>
      <div className="about">
        <b className={title ? '' : 'missing'}>{title || 'No title yet'}</b>
        <small>{youtube.channel}</small>
        <small>
          <Icon /> {audiences[audience].name}
        </small>
      </div>
    </div>
  )
}

// What can be on a thumbnail, besides words.
const subjects = [
  { id: '', name: 'Artwork' },
  { id: 'stream', name: 'My stream' },
  { id: 'camera', name: 'Me' },
  { id: 'own', name: 'A picture' },
]
const spots = [
  { id: 'beside', name: 'Beside the words' },
  { id: 'behind', name: 'Behind the words' },
]

export function StreamDetails({ dialog, youtube, options, seen, pictures }) {
  const modal = useRef(null)
  const input = useRef(null)
  const title = useRef(null)
  const latest = useRef(0)
  const [draft, setDraft] = useState({ streamFor: 'unlisted' })
  const [shown, setShown] = useState('')
  const [words, setWords] = useState('')
  const [colors, setColors] = useState('Tide')
  const [subject, setSubject] = useState('')
  const [own, setOwn] = useState('')
  const [spot, setSpot] = useState('beside')
  const [making, setMaking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = !!youtube.link

  useImperativeHandle(dialog, () => ({
    open() {
      const { streamTitle, streamAbout, streamFor, streamKids, aboutMe } = options
      setDraft({ streamTitle, streamAbout, streamFor, streamKids, aboutMe })
      setShown('')
      setWords(streamTitle.slice(0, 48))
      setMaking(false)
      setError('')
      modal.current.showModal()
      title.current.focus()
    },
  }))
  const change = (fields) => setDraft((prev) => ({ ...prev, ...fields }))
  async function use(work) {
    const mine = ++latest.current
    setError('')
    try {
      const thumbnail = await work
      // Only the newest one counts while someone is typing.
      if (mine !== latest.current) return
      change({ thumbnail })
      setShown((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(thumbnail)
      })
    } catch {
      setError('Could not open that picture. Try a PNG or JPG.')
    }
  }
  // Redraws shortly after the last change, so typing stays smooth.
  useEffect(() => {
    if (!making || !words.trim()) return
    const timer = setTimeout(
      () =>
        use(
          youtube.makeThumbnail({
            ...{ text: words, colors, beside: spot === 'beside' },
            from: subject === 'own' ? own : subject,
          }),
        ),
      160,
    )
    return () => clearTimeout(timer)
  }, [making, words, colors, subject, own, spot])
  function close() {
    latest.current++
    setMaking(false)
    modal.current.close()
  }
  return (
    <dialog ref={modal} className="details" onCancel={() => setMaking(false)}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          const result = await youtube.save(draft)
          setBusy(false)
          if (result.ok) close()
          else setError(result.note)
        }}
      >
        <div className="line">
          <h2>YouTube details</h2>
          <button type="button" aria-label="Close details" onClick={close}>
            <X />
          </button>
        </div>
        <div className="columns">
          <div>
            <StreamCard
              youtube={youtube}
              title={draft.streamTitle}
              audience={draft.streamFor}
              picture={shown || youtube.picture}
              live={running && seen}
              large
            />
            <div className="row">
              <button type="button" onClick={() => input.current.click()}>
                <ImagePlus />
                Choose picture
              </button>
              <button type="button" aria-pressed={making} onClick={() => setMaking(!making)}>
                <Sparkles />
                Design one
              </button>
            </div>
            <input
              ref={input}
              hidden
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Choose thumbnail"
              onChange={(e) => {
                const [file] = e.target.files
                e.target.value = ''
                if (!file) return
                setMaking(false)
                use(youtube.pickThumbnail(file))
              }}
            />
            {making && (
              <div className="maker">
                <input
                  aria-label="Words on the thumbnail"
                  type="text"
                  maxLength={48}
                  placeholder="A few big words"
                  value={words}
                  onChange={(e) => setWords(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault()
                  }}
                />
                <div className="tones" role="group" aria-label="Colors">
                  {Object.entries(palettes).map(([name, tones]) => (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={colors === name}
                      style={{
                        '--tone': `linear-gradient(120deg, ${tones[1]}, ${tones[2]} 45%, ${tones[5]} 70%, ${tones[3]})`,
                      }}
                      onClick={() => setColors(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <Segments
                  label="Picture on the thumbnail"
                  items={subjects.filter(({ id }) => youtube.shows[id] ?? true)}
                  value={subject}
                  choose={setSubject}
                />
                {subject === 'own' && (
                  <PictureLibrary pictures={pictures} chosen={own} show={setOwn} />
                )}
                {subject && (
                  <Segments
                    label="Where the picture goes"
                    items={spots}
                    value={spot}
                    choose={setSpot}
                  />
                )}
              </div>
            )}
          </div>
          <div>
            <label className="field">
              <span>
                Title <small>{(draft.streamTitle || '').length} / 100</small>
              </span>
              <input
                ref={title}
                aria-label="Stream title"
                type="text"
                required
                maxLength={100}
                placeholder="What are you streaming?"
                value={draft.streamTitle || ''}
                onChange={(e) => change({ streamTitle: clean(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Description</span>
              <textarea
                aria-label="Stream description"
                rows={7}
                maxLength={4000}
                placeholder="Tell people what to expect, and add your links."
                value={draft.streamAbout || ''}
                onChange={(e) => change({ streamAbout: clean(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>
                About you <small>Only for the assistant</small>
              </span>
              <textarea
                aria-label="About you, for the assistant"
                rows={2}
                maxLength={1000}
                placeholder="Who you are, your links, and how you like to write."
                value={draft.aboutMe || ''}
                onChange={(e) => change({ aboutMe: e.target.value })}
              />
            </label>
            <Audience
              value={draft.streamFor}
              disabled={running}
              choose={(streamFor) => change({ streamFor })}
            />
            <label>
              <input
                type="checkbox"
                disabled={running}
                checked={!!draft.streamKids}
                onChange={(e) => change({ streamKids: e.target.checked })}
              />
              This stream is made for children
            </label>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="foot">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className={'primary' + (busy ? ' busy' : '')} disabled={busy}>
            {busy ? 'Saving…' : running ? 'Update on YouTube' : 'Save'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
