import { useEffect, useState } from 'react'
import { Moon, Radio, Scissors, Settings2, Sun } from 'lucide-react'
import { pictureOf, profiles } from '../studio/options.mjs'

const changing = ['Starting', 'Finishing']

// The shapes of assets/logo.svg. The colors behind them come from the header.
const Logo = () => (
  <svg viewBox="96 96 336 320" fill="currentColor" stroke="none" aria-hidden="true">
    <rect x="106" y="204" width="50" height="104" rx="25" />
    <rect x="182" y="136" width="50" height="240" rx="25" />
    <path d="M258 164Q258 116 296 143L404 222Q450 256 404 290L296 369Q258 396 258 348Z" />
  </svg>
)

const clockText = (seconds) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .slice(seconds < 3600 ? 1 : 0)
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
// Counts by itself, so a passing second does not redraw the rest of the studio.
function Clock({ since }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [since])
  return <time>{clockText(since ? Math.max(0, Math.floor((now - since) / 1000)) : 0)}</time>
}

export function Header({ options, update, outputs, canStart, openGoLive, openSettings, clips }) {
  const { live, recording, phase, since, seen, start, stop } = outputs
  const night = options.appearance === 'night'
  const sending = live === 'Sending'
  const onAir = sending && seen
  return (
    <header>
      <strong>
        <i>
          <Logo />
        </i>
        Vopicast
      </strong>
      <span
        className={'state' + (onAir ? ' onair' : phase ? ' red' : '')}
        data-state={live && recording ? live + ' + recording' : phase || 'Preview'}
      >
        {onAir ? 'LIVE' : sending ? 'SENDING' : phase || 'Ready'}
        {live && recording ? ' · REC' : ''} {phase && <Clock since={since} />}
      </span>
      <div className="actions">
        <select
          aria-label="Quality"
          value={pictureOf(options).quality}
          disabled={!!phase}
          onChange={(e) => update({ quality: e.target.value })}
        >
          {Object.keys(profiles).map((name) => (
            <option key={name} value={name} disabled={options.tall && name.endsWith('60')}>
              {name.replace('p', 'p · ')} fps
            </option>
          ))}
        </select>
        <button
          className="icon appearance"
          aria-label="Toggle theme"
          title="Switch between light and dark"
          onClick={() => update({ appearance: night ? 'day' : 'night' })}
        >
          {night ? <Sun /> : <Moon />}
        </button>
        <button className="icon" aria-label="Settings" onClick={openSettings}>
          <Settings2 />
        </button>
        {clips.available && options.clips && (
          <button
            className={'clip' + (clips.saving ? ' busy' : '')}
            aria-label="Save clip"
            title={`Save the last ${options.clipSeconds} seconds · Ctrl + Shift + F11`}
            disabled={clips.state !== 'on' || clips.saving}
            onClick={clips.save}
          >
            <Scissors />
            <span>Clip</span>
          </button>
        )}
        {recording ? (
          <button
            className={live ? '' : 'stop'}
            disabled={changing.includes(recording)}
            onClick={() => stop('recording')}
          >
            ■ Stop recording
          </button>
        ) : (
          <button disabled={!canStart || live === 'Starting'} onClick={() => start()}>
            <i className="dot" />
            Record
          </button>
        )}
        {live ? (
          <button className="stop" disabled={changing.includes(live)} onClick={() => stop('live')}>
            ■ End stream
          </button>
        ) : (
          <button
            className="primary"
            disabled={!canStart || recording === 'Starting'}
            onClick={openGoLive}
          >
            <Radio />
            Go live
          </button>
        )}
      </div>
    </header>
  )
}
