import { settle } from '../media/spots.mjs'
import { useRef } from 'react'
import {
  ExternalLink,
  ImagePlus,
  Music,
  Pause,
  Play,
  Plus,
  Shuffle,
  SkipForward,
  X,
} from 'lucide-react'
import { corners } from '../studio/options.mjs'
import { musicPlaces } from '../studio/songs.mjs'
import { Switch } from './Switch'

const Files = ({ input, name, accept, several, choose }) => (
  <input
    ref={input}
    hidden
    type="file"
    accept={accept}
    multiple={several}
    aria-label={'Choose ' + name.toLowerCase()}
    onChange={(e) => {
      const files = [...e.target.files]
      e.target.value = ''
      if (files.length) choose(files)
    }}
  />
)

// The first press picks a file. After that the same button switches it on and off.
function Extra({ Icon, name, on, chosen, accept, several, choose, toggle, children }) {
  const input = useRef(null)
  const state = chosen ? (on ? 'On' : 'Off') : 'Add'
  return (
    <>
      <button
        className="source"
        aria-label={name + ' · ' + state}
        aria-pressed={on}
        onClick={() => (chosen ? toggle() : input.current.click())}
      >
        <Icon />
        {name}
        <em>{state}</em>
        {chosen && <i />}
      </button>
      <Files {...{ input, name, accept, several, choose }} />
      {on && <div className="extra">{children(() => input.current.click())}</div>}
    </>
  )
}
const Level = ({ label, value, max = 100, change }) => (
  <input
    aria-label={label}
    type="range"
    min="0"
    max={max}
    value={value}
    style={{ '--level': (value / max) * 100 + '%' }}
    onChange={(e) => change(+e.target.value)}
  />
)

export function Extras({ extras, music, options, update, phase, openPage }) {
  const { logo, chooseLogo } = extras
  const { songs, current, listening, playing } = music
  return (
    <div className="panel">
      <div className="line">
        <h2>Extras</h2>
      </div>
      <Extra
        Icon={ImagePlus}
        name="Logo"
        accept="image/*"
        chosen={!!logo}
        on={!!logo && options.logoOn}
        choose={([file]) => chooseLogo(file)}
        toggle={() => update({ logoOn: !options.logoOn })}
      >
        {(change) => (
          <>
            <div className="row">
              <select
                aria-label="Logo position"
                value={options.logoCorner}
                onChange={(e) => update(settle(options, { logoCorner: e.target.value }))}
              >
                {corners.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <button onClick={change}>Change</button>
            </div>
            <input
              aria-label="Logo size"
              type="range"
              min="60"
              max="300"
              value={options.logoSize}
              style={{ '--level': (options.logoSize - 60) / 2.4 + '%' }}
              onChange={(e) => update({ logoSize: +e.target.value })}
            />
          </>
        )}
      </Extra>
      <Extra
        Icon={Music}
        name="Music"
        accept="audio/*"
        several
        chosen={!!songs.length}
        on={!!songs.length && options.musicOn}
        choose={music.add}
        toggle={() => update({ musicOn: !options.musicOn })}
      >
        {(change) => (
          <>
            <ul className="songs" aria-label="Songs">
              {songs.map(({ id, name }) => {
                const now = playing && id === current
                return (
                  <li key={id} aria-current={now || undefined}>
                    <button
                      className="icon"
                      aria-label={(now && listening ? 'Stop ' : 'Play ') + name}
                      disabled={!!phase}
                      onClick={() => music.listen(id)}
                    >
                      {now && listening ? <Pause /> : <Play />}
                    </button>
                    <span title={name}>{name}</span>
                    <button
                      className="icon"
                      aria-label={'Remove ' + name}
                      onClick={() => music.remove(id)}
                    >
                      <X />
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="row">
              <button onClick={change}>
                <Plus />
                Add songs
              </button>
              <button
                className="icon"
                aria-label="Shuffle"
                title="Play in any order"
                aria-pressed={options.musicShuffle}
                onClick={() => update({ musicShuffle: !options.musicShuffle })}
              >
                <Shuffle />
              </button>
              <button
                className="icon"
                aria-label="Next song"
                title="Next song"
                disabled={!playing || songs.length < 2}
                onClick={music.skip}
              >
                <SkipForward />
              </button>
            </div>
            <Level
              label="Music volume"
              value={options.music}
              change={(music) => update({ music })}
            />
            <small>Plays on Starting soon and Be right back while you stream or record.</small>
            <Switch
              checked={options.musicInGame}
              change={(musicInGame) => update({ musicInGame })}
              note="Goes quieter while you talk."
            >
              Also play softly in every scene
            </Switch>
            {options.musicInGame && (
              <Level
                label="Soft music volume"
                value={options.musicQuiet}
                max={50}
                change={(musicQuiet) => update({ musicQuiet })}
              />
            )}
          </>
        )}
      </Extra>
      {(options.musicOn || !songs.length) && openPage && (
        <details className="places">
          <summary>Where to get music</summary>
          <p>
            Platforms can mute or stop a stream for a song you may not use. “Royalty-free” does not
            always mean free to stream, so read the page first.
          </p>
          {musicPlaces.map(({ id, name, note }) => (
            <button key={id} onClick={() => openPage(id)}>
              <span>
                {name}
                <small>{note}</small>
              </span>
              <ExternalLink />
            </button>
          ))}
        </details>
      )}
    </div>
  )
}
