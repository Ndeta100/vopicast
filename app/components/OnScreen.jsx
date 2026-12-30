import { useEffect, useState } from 'react'
import { Heart, Link, Play, Square, Target, Timer } from 'lucide-react'
import { clock, MOST_LINKS, places, tidyLinks } from '../media/widgets.mjs'
import { movable, putBack, spotOf } from '../media/spots.mjs'
import { Switch } from './Switch'

// One thing on the stream picture: a switch, and what it needs once it is on.
function Piece({ Icon, name, on, toggle, children }) {
  return (
    <>
      <button
        className="source"
        aria-label={name + ' · ' + (on ? 'On' : 'Off')}
        aria-pressed={on}
        onClick={toggle}
      >
        <Icon />
        {name}
        <em>{on ? 'On' : 'Off'}</em>
        <i />
      </button>
      {on && <div className="extra">{children}</div>}
    </>
  )
}
const OWN = 'Where I put it'
const Place = ({ id, options, update }) => {
  const key = id + 'Place'
  const own = !!spotOf(options, id)
  return (
    <select
      aria-label={movable[id] + ' position'}
      value={own ? OWN : options[key]}
      onChange={(e) => update({ [key]: e.target.value, ...putBack(options, id) })}
    >
      {own && <option disabled>{OWN}</option>}
      {places.map((place) => (
        <option key={place}>{place}</option>
      ))}
    </select>
  )
}
const Words = ({ label, value, most = 30, change }) => (
  <input
    type="text"
    aria-label={label}
    placeholder={label}
    maxLength={most}
    value={value}
    onChange={(e) => change(e.target.value)}
  />
)
// Keeps what is being typed, so the field can be empty for a moment.
function Count({ label, value, min, max, change }) {
  const [typed, setTyped] = useState(null)
  return (
    <label className="count">
      {label}
      <input
        type="number"
        {...{ min, max }}
        value={typed ?? value}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value)
          const n = Math.round(+e.target.value)
          if (e.target.value && n >= min && n <= max) change(n)
        }}
      />
    </label>
  )
}
function Left({ end }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  return <output>{end > now ? clock(end - now) : 'Done'}</output>
}

export function OnScreen({ options, update, chat }) {
  const { goalOn, timerOn, latestOn, linksOn, timerEnd } = options
  const flip = (key) => () => update({ [key]: !options[key] })
  return (
    <div className="panel">
      <div className="line">
        <h2>On screen</h2>
      </div>
      <small>Drag them on the picture. Pull the corner to resize, double-click to put back.</small>
      <Piece Icon={Timer} name="Countdown" on={timerOn} toggle={flip('timerOn')}>
        <Words
          label="Words above the time"
          value={options.timerText}
          change={(timerText) => update({ timerText })}
        />
        <div className="row">
          <Count
            label="Minutes"
            min={1}
            max={600}
            value={options.timerMinutes}
            change={(timerMinutes) => update({ timerMinutes })}
          />
          {timerEnd ? (
            <button onClick={() => update({ timerEnd: 0 })}>
              <Square />
              Stop <Left end={timerEnd} />
            </button>
          ) : (
            <button onClick={() => update({ timerEnd: Date.now() + options.timerMinutes * 60000 })}>
              <Play />
              Start
            </button>
          )}
        </div>
        <Place id="timer" {...{ options, update }} />
      </Piece>
      <Piece Icon={Target} name="Goal" on={goalOn} toggle={flip('goalOn')}>
        <Words
          label="Name of the goal"
          value={options.goalText}
          change={(goalText) => update({ goalText })}
        />
        <div className="row">
          <Count
            label="Now"
            min={0}
            max={999999}
            value={options.goalNow}
            change={(goalNow) => update({ goalNow })}
          />
          <Count
            label="Goal"
            min={1}
            max={999999}
            value={options.goalEnd}
            change={(goalEnd) => update({ goalEnd })}
          />
        </div>
        <Switch
          checked={options.goalCounts}
          change={(goalCounts) => update({ goalCounts })}
          note={
            chat === 'on'
              ? 'New and gifted subs. Renewals do not count.'
              : 'Connect your Twitch channel in Chat first.'
          }
        >
          Count new Twitch subs
        </Switch>
        <Place id="goal" {...{ options, update }} />
      </Piece>
      <Piece Icon={Heart} name="Latest supporter" on={latestOn} toggle={flip('latestOn')}>
        <Words
          label="Name"
          most={40}
          value={options.latestWho}
          change={(latestWho) => update({ latestWho })}
        />
        <small>
          {chat === 'on'
            ? 'Changes by itself with each sub, gift, cheer or raid on Twitch.'
            : 'Type a name, or connect Twitch in Chat to fill it in by itself.'}
        </small>
        <Place id="latest" {...{ options, update }} />
      </Piece>
      <Piece Icon={Link} name="My links" on={linksOn} toggle={flip('linksOn')}>
        <Links value={options.links} change={(links) => update({ links })} />
        <small>One on each line, up to {MOST_LINKS}. They take turns.</small>
        <Place id="links" {...{ options, update }} />
      </Piece>
    </div>
  )
}
function Links({ value, change }) {
  const [typed, setTyped] = useState(null)
  return (
    <textarea
      aria-label="My links"
      rows={3}
      placeholder={'instagram.com/you\ntiktok.com/@you'}
      value={typed ?? value.join('\n')}
      onBlur={() => setTyped(null)}
      onChange={(e) => {
        setTyped(e.target.value)
        change(tidyLinks(e.target.value.split('\n')))
      }}
    />
  )
}
