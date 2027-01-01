import { Segments } from './Segments'
import { Slider } from './Slider'
import {
  ArrowLeftRight,
  ChevronRight,
  Mic,
  Monitor,
  SlidersHorizontal,
  Video,
  ZoomIn,
} from 'lucide-react'
import { fills, opened } from '../media/scene.mjs'
import { labels } from '../studio/options.mjs'

const zoom = { min: 1, max: 3, step: 0.1, reset: 1, show: (n) => n.toFixed(1) + '×' }
const edges = {
  ...{ min: 0, max: 100, step: 5, reset: null },
  show: (n) => (n === null ? 'Automatic' : n + '%'),
}
const hearing = {
  waiting: 'Viewers hear your game as soon as it fills your screen.',
  failed: 'Windows cannot pick out the sound of this one. Choose Everything.',
}
const icons = { screen: Monitor, camera: Video, mic: Mic }
export function Sources({ sources, options, update, reading, keys, openSettings }) {
  const { active, pending, toggle, sourceName, sound, setSound, soundState } = sources
  const game = options.kind === 'game'
  const screen = active.screen && sources.media.current.screen
  // Only a screen of another shape than the picture has something to cut.
  const uneven =
    screen && !options.tall && Math.abs(screen.videoWidth / screen.videoHeight - 16 / 9) > 0.02
  const filled = uneven && fills(options, screen)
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
        <button
          className="switch"
          aria-pressed={reading.on}
          title="Shows viewers the part around your mouse, large enough to read"
          onClick={reading.toggle}
        >
          <ZoomIn />
          {reading.on ? 'Zoom back out' : 'Zoom in to read'}
          <small>{keys ? 'Ctrl + Shift + F12' : ''}</small>
        </button>
      )}
      {active.screen && (
        <Slider
          label="Screen zoom"
          name="screenZoom"
          value={options.screenZoom}
          {...zoom}
          update={update}
        />
      )}
      {filled && (
        <>
          <Slider
            label="Show the edges"
            name="screenSides"
            value={options.screenSides}
            {...edges}
            update={update}
          />
          <small>
            {options.screenSides === null
              ? opened(options, screen)
                ? 'Something stands at the edge of your screen, so viewers see all of it, with soft bars. Press Fill the picture to cut the edges instead.'
                : 'Your screen has another shape than a stream, so its edges are cut. When a game keeps a score or button there, viewers see more by themselves.'
              : 'Click the number to let Vopicast decide.'}
          </small>
        </>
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
