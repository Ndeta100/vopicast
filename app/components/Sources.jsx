import { Segments } from './Segments'
import { Slider } from './Slider'
import { ArrowLeftRight, ChevronRight, Mic, Monitor, SlidersHorizontal, Video } from 'lucide-react'
import { labels } from '../studio/options.mjs'

const zoom = { min: 1, max: 3, step: 0.1, reset: 1, show: (n) => n.toFixed(1) + '×' }
const hearing = {
  waiting: 'Viewers hear your game as soon as it fills your screen.',
  failed: 'Windows cannot pick out the sound of this one. Choose Everything.',
}
const icons = { screen: Monitor, camera: Video, mic: Mic }
export function Sources({ sources, options, update, openSettings }) {
  const { active, pending, toggle, sourceName, sound, setSound, soundState } = sources
  const game = options.kind === 'game'
  return (
    <div className="panel">
      <div className="line">
        <h2>Sources</h2>
        <button className="icon" aria-label="Device settings" onClick={openSettings}>
          <SlidersHorizontal />
        </button>
      </div>
      <div className="tiles">
        {Object.entries(labels).map(([id, label]) => {
          const Icon = icons[id]
          return (
            <button
              key={id}
              className="source"
              aria-label={label + ' · ' + (active[id] ? 'On' : 'Off')}
              aria-pressed={!!active[id]}
              disabled={!!pending}
              onClick={() => toggle(id)}
            >
              <Icon />
              {id === 'mic' ? 'Microphone' : label}
              <em>{pending === id ? '…' : active[id] ? 'On' : 'Off'}</em>
              <i />
            </button>
          )
        })}
      </div>
      {active.screen && (
        <Slider
          label="Screen zoom"
          name="screenZoom"
          value={options.screenZoom}
          {...zoom}
          update={update}
        />
      )}
      {active.screen && (
        <button
          className="switch"
          disabled={!!pending}
          title={sourceName}
          onClick={() => toggle('screen', { replace: true })}
        >
          <ArrowLeftRight />
          Switch screen
          <ChevronRight />
        </button>
      )}
      <label className="sound">
        <input
          type="checkbox"
          disabled={!!pending}
          checked={sound}
          onChange={(e) => setSound(e.target.checked)}
        />{' '}
        {game ? 'Game sound' : 'Sound from this PC'}
      </label>
      {sound && sources.canHearApp && (
        <div className="hearing">
          <Segments
            label="What viewers hear"
            items={[
              { id: true, name: game ? 'Only the game' : 'Only the app' },
              { id: false, name: 'Everything', hint: 'Also calls, music and notifications' },
            ]}
            value={options.onlyApp}
            disabled={!!pending}
            choose={sources.chooseSound}
          />
          <small>
            {!options.onlyApp
              ? 'Also calls, music and notifications.'
              : (hearing[soundState] ??
                (game
                  ? 'Notifications and calls stay private.'
                  : 'When you share one app. A whole screen shares everything.'))}
          </small>
        </div>
      )}
    </div>
  )
}
