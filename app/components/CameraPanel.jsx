import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Pipette, RotateCcw } from 'lucide-react'
import { cameraName, camerasIn } from '../media/devices.mjs'
import { applyLens, automatic, lensOf } from '../media/lens.mjs'
import {
  backgrounds,
  clothColor,
  clothIn,
  strongColor,
  cutsOut,
  lookDefaults,
  lookOf,
  looks,
  tones,
} from '../media/looks.mjs'
import { onPerson, personState, tryAgain } from '../media/person.mjs'
import { Segments } from './Segments'
import { Slider } from './Slider'
import { Switch } from './Switch'

const zoom = { min: 1, max: 3, step: 0.1, reset: 1, show: (n) => n.toFixed(1) + '×' }
const side = {
  min: 0,
  max: 1,
  step: 0.01,
  reset: 0.5,
  show: (n) => (Math.abs(n - 0.5) < 0.005 ? 'Middle' : Math.round(n * 100) + '%'),
}
const light = { min: 0, max: 100, step: 5, reset: 0, show: (n) => (n ? '+' + n + '%' : 'Off') }
const percent = { min: 0, max: 100, step: 1, show: (n) => n + '%' }
const signed = (n) => (n > 0 ? '+' + n : String(n))
const borders = {
  theme: 'Theme color',
  none: 'No border',
  '#ffffff': 'White',
  '#101216': 'Black',
  '#ff4d6d': 'Red',
  '#ffd23f': 'Yellow',
  '#3ddc97': 'Green',
}
const tabs = [
  { id: 'look', name: 'Look' },
  { id: 'background', name: 'Background' },
  { id: 'position', name: 'Frame' },
  { id: 'lens', name: 'Lens' },
]

function Look({ options, update }) {
  const current = lookOf(options)
  return (
    <>
      <div className="chips" role="group" aria-label="Camera look">
        {Object.keys(looks).map((name) => (
          <button key={name} aria-pressed={current === name} onClick={() => update(looks[name])}>
            {name}
          </button>
        ))}
      </div>
      <Slider
        label="Camera light"
        name="light"
        value={options.light}
        {...light}
        show={(n) => (options.autoLight ? 'Auto' : light.show(n))}
        resetTo={{ autoLight: !options.autoLight }}
        update={(patch) => update({ autoLight: false, ...patch })}
      />
      <details className="fine">
        <summary>Fine tune</summary>
        {Object.entries(tones).map(([key, { name, min, max }]) => (
          <Slider
            key={key}
            label={name}
            name={key}
            value={options[key]}
            {...{ min, max, update }}
            step={1}
            reset={0}
            show={signed}
          />
        ))}
      </details>
    </>
  )
}

function Background({ options, update, desktop, media }) {
  const state = useSyncExternalStore(onPerson, personState)
  const { camBackground } = options
  const finds = ['blur', 'remove'].includes(camBackground)
  // Many people press Green screen without a cloth. Say so instead of showing a strange picture.
  const [bare, setBare] = useState(false)
  const [weak, setWeak] = useState(false)
  const { camKey, camKeyRange } = options
  useEffect(() => {
    setBare(false)
    if (camBackground !== 'green') return
    const look = () => setBare(clothIn(media.current.camera, { camKey, camKeyRange }) < 0.08)
    const timer = setInterval(look, 1000)
    return () => clearInterval(timer)
  }, [camBackground, camKey, camKeyRange])
  return (
    <>
      <div className="chips pairs" role="group" aria-label="Background">
        {Object.entries(backgrounds)
          .filter(([id]) => desktop || !['blur', 'remove'].includes(id))
          .map(([id, { name }]) => (
            <button
              key={id}
              aria-pressed={camBackground === id}
              onClick={() => {
                tryAgain()
                update({ camBackground: id })
              }}
            >
              {name}
            </button>
          ))}
      </div>
      {camBackground === 'blur' && (
        <Slider
          label="How soft"
          name="camBlur"
          value={options.camBlur}
          {...percent}
          reset={lookDefaults.camBlur}
          update={update}
        />
      )}
      {camBackground === 'green' && (
        <>
          <div className="row">
            <label className="tint">
              <input
                type="color"
                aria-label="Color of the cloth"
                value={options.camKey}
                onChange={(e) => {
                  setWeak(!strongColor(e.target.value))
                  if (strongColor(e.target.value)) update({ camKey: e.target.value })
                }}
              />
              Cloth color
            </label>
            <button
              onClick={() => {
                const camKey = clothColor(media.current.camera)
                setWeak(!camKey)
                if (camKey) update({ camKey })
              }}
            >
              <Pipette />
              Match my cloth
            </button>
          </div>
          {(bare || weak) && (
            <div role="alert" className="hold">
              {weak
                ? 'That color is too pale or dark. A green or blue cloth works best.'
                : 'There is no cloth of this color behind you.'}
              {desktop && (
                <button onClick={() => update({ camBackground: 'remove' })}>
                  Remove my room without a cloth
                </button>
              )}
            </div>
          )}
          <Slider
            label="How much to remove"
            name="camKeyRange"
            value={options.camKeyRange}
            {...percent}
            reset={lookDefaults.camKeyRange}
            update={update}
          />
        </>
      )}
      {finds && state === 'starting' && <small role="status">Getting ready…</small>}
      {finds && state === 'absent' && (
        <small role="alert">
          Vopicast does not see anyone, so everything stays hidden. More light on your face helps.
        </small>
      )}
      {finds && state === 'failed' && (
        <div role="alert" className="hold">
          Could not find you in the picture. Your room stays hidden.
          <button onClick={tryAgain}>Try again</button>
        </div>
      )}
      <small>
        {camBackground === 'none'
          ? 'Hide your room or stand in front of your game.'
          : finds
            ? 'Works on this PC. Your picture is not sent anywhere. Very fast moves can show a little of the room.'
            : 'Hang the cloth flat with even light. Match my cloth reads the top corners.'}{' '}
        {camBackground !== 'none' && 'If Vopicast crashes, viewers do not see your camera.'}
      </small>
    </>
  )
}

function Frame({ options, update, active }) {
  const cut = cutsOut(options)
  const upright = !!active.screen && options.tall
  const floats = options.tallLayout === 'float'
  const mixed = !!active.screen && (!options.tall || floats)
  return (
    <>
      {upright && (
        <Segments
          label="Tall picture layout"
          items={[
            { id: 'stack', name: 'Own part' },
            { id: 'float', name: 'Over the game' },
          ]}
          value={options.tallLayout}
          choose={(tallLayout) =>
            update({ tallLayout, ...(tallLayout === 'float' ? { fill: null } : {}) })
          }
        />
      )}
      <small>You can also drag your camera on the picture, and scroll over it to zoom.</small>
      <Slider label="Camera zoom" name="zoom" value={options.zoom} {...zoom} update={update} />
      <Slider
        label="Move me left or right"
        name="cameraX"
        value={options.cameraX}
        {...side}
        update={update}
      />
      {options.zoom > 1 && (
        <Slider
          label="Move me up or down"
          name="cameraY"
          value={options.cameraY}
          {...side}
          update={update}
        />
      )}
      <Switch checked={options.mirror} change={(mirror) => update({ mirror })}>
        Mirror my camera
      </Switch>
      {mixed && (
        <Slider
          label="Size over the screen"
          name="size"
          value={options.size}
          min={100}
          max={480}
          step={5}
          reset={210}
          show={(n) => Math.round((n / 1280) * 100) + '%'}
          update={update}
        />
      )}
      {mixed && !cut && (
        <Segments
          label="Camera shape"
          items={['Circle', 'Square', 'Wide'].map((id) => ({ id, name: id }))}
          value={options.shape}
          choose={(shape) => update({ shape })}
        />
      )}
      {cut ? (
        <small>Without a background there is no frame around you.</small>
      ) : (
        <>
          <div className="dots" role="group" aria-label="Border color">
            {Object.entries(borders).map(([id, name]) => (
              <button
                key={id}
                title={name}
                aria-label={name}
                aria-pressed={options.frameColor === id}
                data-is={id}
                style={id.startsWith('#') ? { '--dot': id } : undefined}
                onClick={() => update({ frameColor: id })}
              />
            ))}
            <input
              type="color"
              aria-label="Own border color"
              title="Own color"
              value={options.frameColor.startsWith('#') ? options.frameColor : '#8eeaff'}
              onChange={(e) => update({ frameColor: e.target.value })}
            />
          </div>
          {options.frameColor !== 'none' && (
            <Slider
              label="Border width"
              name="frameWidth"
              value={options.frameWidth}
              min={0}
              max={24}
              step={1}
              reset={lookDefaults.frameWidth}
              show={(n) => n || 'None'}
              update={update}
            />
          )}
          <Switch checked={options.frameShadow} change={(frameShadow) => update({ frameShadow })}>
            Soft shadow
          </Switch>
        </>
      )}
    </>
  )
}

const shows = {
  exposureTime: (n) => (n >= 10000 ? (n / 10000).toFixed(1) + ' s' : '1/' + Math.round(10000 / n)),
  exposureCompensation: (n) => signed(+n.toFixed(1)),
  colorTemperature: (n) => Math.round(n) + ' K',
}
function Lens({ options, update, media, active }) {
  const track = active && media.current.camera?.srcObject?.getVideoTracks()[0]
  const id = track?.getSettings?.().deviceId ?? ''
  const saved = options.lenses[id] ?? {}
  const [, look] = useState(0)
  const [refused, setRefused] = useState(false)
  const work = useRef({ busy: false, next: null })
  useEffect(() => {
    // Cameras report what they really chose a moment later.
    const timer = setInterval(() => look((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  // One change at a time. While the camera is busy, only the newest is kept.
  async function set(patch) {
    const next = { ...saved, ...patch }
    update(({ lenses }) => {
      const { [id]: _, ...others } = lenses
      return { lenses: { ...others, [id]: next } }
    })
    work.current.next = next
    if (work.current.busy) return
    work.current.busy = true
    while (work.current.next) {
      const now = work.current.next
      work.current.next = null
      setRefused(!(await applyLens(track, now)))
    }
    work.current.busy = false
    look((n) => n + 1)
  }
  const parts = lensOf(track, saved)
  if (!parts.length)
    return (
      <small>
        This camera does not let other programs change its lens. Use Look for light and color.
      </small>
    )
  return (
    <>
      {parts.map(({ mode, name, auto, manual, isAuto, values }) => (
        <div className="lens" key={mode}>
          {auto && manual && (
            <Switch
              checked={isAuto}
              change={(on) =>
                set({
                  [mode]: on ? 'continuous' : 'manual',
                  ...(on
                    ? {}
                    : Object.fromEntries(
                        values
                          .filter(({ when }) => when === 'manual')
                          .map(({ key, value }) => [key, value]),
                      )),
                })
              }
            >
              Automatic {name.toLowerCase()}
            </Switch>
          )}
          {values
            .filter(({ when }) => (when === 'auto') === isAuto)
            .map(({ key, label, min, max, step, value }) => (
              <Slider
                key={key}
                label={label}
                name={key}
                value={value}
                {...{ min, max, step }}
                show={shows[key] ?? ((n) => Math.round(((n - min) / (max - min)) * 100) + '%')}
                resetTo={auto ? { [mode]: 'continuous' } : {}}
                update={(patch) =>
                  set(isAuto || !manual || patch[mode] ? patch : { [mode]: 'manual', ...patch })
                }
              />
            ))}
        </div>
      ))}
      {refused && <small role="alert">Your camera did not accept that change.</small>}
      <button className="link" onClick={() => set(automatic(track))}>
        <RotateCcw />
        Back to automatic
      </button>
      <small>
        Fixed light and white balance stop the picture from flickering between bright and dark.
        Saved for this camera.
      </small>
    </>
  )
}

// Everything about how someone looks on camera, with the picture itself as the preview.
export function CameraPanel({ options, update, desktop, media, active, sources }) {
  const [tab, setTab] = useState('look')
  const cameras = camerasIn(sources.devices)
  const now = media.current.camera?.srcObject?.getVideoTracks()[0]?.getSettings().deviceId
  return (
    <div className="panel cameraPanel">
      <div className="line">
        <h2>Camera</h2>
      </div>
      {cameras.length > 1 && (
        <select
          aria-label="Which camera"
          disabled={!!sources.pending}
          value={cameras.some(({ deviceId }) => deviceId === now) ? now : ''}
          onChange={(e) => sources.chooseCamera(e.target.value)}
        >
          {!cameras.some(({ deviceId }) => deviceId === now) && <option value="">Camera</option>}
          {cameras.map((camera, i) => (
            <option key={camera.deviceId} value={camera.deviceId}>
              {cameraName(camera, i)}
            </option>
          ))}
        </select>
      )}
      <Segments label="Camera settings" items={tabs} value={tab} choose={setTab} />
      {tab === 'look' && <Look {...{ options, update }} />}
      {tab === 'background' && <Background {...{ options, update, desktop, media }} />}
      {tab === 'position' && <Frame {...{ options, update, active }} />}
      {tab === 'lens' && <Lens {...{ options, update, media }} active={active.camera} />}
    </div>
  )
}
