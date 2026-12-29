import { useRef } from 'react'
import { ImagePlus, Music, Pause, Play } from 'lucide-react'
import { corners } from '../studio/options.mjs'

// The first press picks a file. After that the same button switches it on and off.
function Extra({ Icon, name, on, chosen, accept, choose, toggle, children }) {
  const input = useRef(null)
  return (
    <>
      <button
        className="source"
        aria-label={name + ' · ' + (chosen ? (on ? 'On' : 'Off') : 'Add')}
        aria-pressed={on}
        onClick={() => (chosen ? toggle() : input.current.click())}
      >
        <Icon />
        {name}
        <em>{chosen ? (on ? 'On' : 'Off') : 'Add'}</em>
        {chosen && <i />}
      </button>
      <input
        ref={input}
        hidden
        type="file"
        accept={accept}
        aria-label={'Choose ' + name.toLowerCase()}
        onChange={(e) => {
          const [file] = e.target.files
          e.target.value = ''
          if (file) choose(file)
        }}
      />
      {on && <div className="extra">{children(() => input.current.click())}</div>}
    </>
  )
}

export function Extras({ extras, options, update, phase }) {
  const { logo, hasMusic, listening, listen, chooseLogo, chooseMusic } = extras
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
        choose={chooseLogo}
        toggle={() => update({ logoOn: !options.logoOn })}
      >
        {(change) => (
          <>
            <div className="row">
              <select
                aria-label="Logo position"
                value={options.logoCorner}
                onChange={(e) => update({ logoCorner: e.target.value })}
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
        chosen={hasMusic}
        on={hasMusic && options.musicOn}
        choose={chooseMusic}
        toggle={() => update({ musicOn: !options.musicOn })}
      >
        {(change) => (
          <>
            <div className="row">
              <button
                className="icon"
                aria-label={listening ? 'Stop music' : 'Listen'}
                disabled={!!phase}
                onClick={listen}
              >
                {listening ? <Pause /> : <Play />}
              </button>
              <span title={options.musicName}>{options.musicName}</span>
              <button onClick={change}>Change</button>
            </div>
            <input
              aria-label="Music volume"
              type="range"
              min="0"
              max="100"
              value={options.music}
              style={{ '--level': options.music + '%' }}
              onChange={(e) => update({ music: +e.target.value })}
            />
            <small>
              Plays on Starting soon and Be right back while you stream or record. Use music you
              have the right to stream.
            </small>
          </>
        )}
      </Extra>
    </div>
  )
}
