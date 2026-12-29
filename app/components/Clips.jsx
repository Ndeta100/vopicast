import { useState } from 'react'
import { FolderOpen, Play, Scissors, Smartphone, Trash2, X } from 'lucide-react'
import { clipLengths } from '../studio/options.mjs'
import { Segments } from './Segments'
import { Switch } from './Switch'

const lengths = clipLengths.map((id) => ({ id, name: id + ' s' }))
const when = (at) => new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
const states = {
  off: 'Ready as soon as you share your screen or start a stream.',
  unable: 'Clips need a graphics card that can encode video.',
}

export function ClipsPanel({ clips, options, update, open }) {
  if (!clips.available) return null
  const { state, saving, list } = clips
  return (
    <div className="panel clips">
      <div className="line">
        <h2>Clips</h2>
        {list.length > 0 && (
          <button className="link" onClick={open}>
            My clips
          </button>
        )}
      </div>
      <Switch checked={options.clips} change={(value) => update({ clips: value })}>
        Keep the last moments ready
      </Switch>
      {options.clips && (
        <>
          <button className="save" disabled={state !== 'on' || saving} onClick={clips.save}>
            <Scissors />
            {saving ? 'Saving…' : `Save the last ${options.clipSeconds} seconds`}
          </button>
          <Segments
            label="Clip length"
            items={lengths}
            value={options.clipSeconds}
            choose={(clipSeconds) => update({ clipSeconds })}
          />
          {!options.tall && (
            <Switch
              checked={options.clipUpright}
              change={(value) => update({ clipUpright: value })}
              note="Your camera on top, the middle of the game below."
            >
              Also make it upright for TikTok and Shorts
            </Switch>
          )}
          <small>
            {states[state] ?? (
              <>
                In a game, press <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F11</kbd>
              </>
            )}
          </small>
        </>
      )}
    </div>
  )
}

function Clip({ clip, clips }) {
  const [sure, setSure] = useState(false)
  const { name, picture, seconds, tall, upright, making, at } = clip
  return (
    <li>
      <button
        className="watch"
        aria-label={'Play clip from ' + when(at)}
        onClick={() => clips.play(name)}
      >
        {picture ? <img src={picture} alt="" /> : <i />}
        <Play />
        {seconds > 0 && <em>{seconds} s</em>}
      </button>
      <span>
        {when(at)}
        <small>{making ? 'Making the upright copy…' : tall ? 'Upright' : 'Wide'}</small>
      </span>
      <div className="row">
        {!tall && !upright && (
          <button
            aria-label="Make an upright copy"
            title="Make an upright copy for TikTok and Shorts"
            className={making ? 'busy' : ''}
            disabled={making}
            onClick={() => clips.upright(name)}
          >
            <Smartphone />
          </button>
        )}
        <button aria-label="Show in folder" title="Show in folder" onClick={() => clips.open(name)}>
          <FolderOpen />
        </button>
        <button
          aria-label={sure ? 'Press again to delete' : 'Delete clip'}
          title={sure ? 'Press again to delete' : 'Delete'}
          className={sure ? 'sure' : ''}
          disabled={making}
          onBlur={() => setSure(false)}
          onClick={() => (sure ? clips.remove(name) : setSure(true))}
        >
          <Trash2 />
        </button>
      </div>
    </li>
  )
}

export function ClipsDialog({ clips, dialog }) {
  return (
    <dialog ref={dialog} className="clipList">
      <div className="line">
        <h2>My clips</h2>
        <button aria-label="Close clips" onClick={() => dialog.current.close()}>
          <X />
        </button>
      </div>
      {clips.list.length ? (
        <ul>
          {clips.list.map((clip) => (
            <Clip key={clip.name} {...{ clip, clips }} />
          ))}
        </ul>
      ) : (
        <p>Clips you save appear here.</p>
      )}
      <div className="foot">
        <small>Saved on this PC in Videos › Vopicast › Clips. Nothing is uploaded.</small>
        <button onClick={() => clips.open()}>
          <FolderOpen />
          Open folder
        </button>
      </div>
    </dialog>
  )
}
