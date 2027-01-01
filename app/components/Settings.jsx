import { cameraName, camerasIn } from '../media/devices.mjs'
import { WindowsDevices } from './WindowsDevices'
import { About } from './About'
import { EncoderCheck } from './EncoderCheck'
import { DeviceCheck } from './DeviceCheck'
import { useRef, useState } from 'react'
import {
  Cpu,
  Info,
  Keyboard,
  LayoutTemplate,
  Mic,
  Palette,
  Radio,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react'
import { backgrounds } from '../media/looks.mjs'
import { corners } from '../studio/options.mjs'
import { transitions } from '../media/transitions.mjs'
const chapters = [
  ['look', 'Look', Palette],
  ['streaming', 'Streaming', Radio, true],
  ['camera', 'Camera setup', Video],
  ['voice', 'Voice', Mic],
  ['layout', 'Camera layout', LayoutTemplate],
  ['privacy', 'Privacy', ShieldCheck],
  ['keys', 'Shortcuts', Keyboard, true],
  ['advanced', 'Advanced', Cpu, true],
  ['about', 'About', Info, true],
]
const Group = ({ id, children }) => (
  <div className="group" data-chapter={id}>
    <h3>{chapters.find(([key]) => key === id)[1]}</h3>
    {children}
  </div>
)

export function Settings({
  settings,
  options,
  update,
  desktop,
  phase,
  labels,
  active,
  pending,
  devices,
  refresh,
  chooseCamera,
  blocked,
  checkSetup,
}) {
  const sheet = useRef(null)
  const [at, setAt] = useState('look')
  const groups = () => [...sheet.current.querySelectorAll('.group')]
  // Everything stays on one page, so the chapters only show and choose where you are.
  function follow() {
    const { scrollTop } = sheet.current
    const passed = groups().filter((group) => group.offsetTop <= scrollTop + 60)
    setAt((passed.at(-1) ?? groups()[0]).dataset.chapter)
  }
  return (
    <dialog className="settings" ref={settings}>
      <nav aria-label="Settings chapters">
        <h2>Settings</h2>
        {chapters
          .filter(([, , , only]) => desktop || !only)
          .map(([id, name, Icon]) => (
            <button
              key={id}
              aria-current={at === id}
              onClick={() =>
                groups()
                  .find((group) => group.dataset.chapter === id)
                  .scrollIntoView({ behavior: 'smooth' })
              }
            >
              <Icon />
              {name}
            </button>
          ))}
        <button className="done" onClick={() => settings.current.close()}>
          Done
        </button>
      </nav>
      <div className="sheet" ref={sheet} onScroll={follow}>
        <Group id="look">
          <div className="card">
            <div className="row">
              {['night', 'day'].map((mode) => (
                <button
                  key={mode}
                  aria-pressed={options.appearance === mode}
                  onClick={() => update({ appearance: mode })}
                >
                  {mode === 'night' ? 'Dark' : 'Light'}
                </button>
              ))}
            </div>
            <label>
              Change between scenes
              <select
                value={options.transition}
                onChange={(e) => update({ transition: e.target.value })}
              >
                {transitions.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <p>Automatic picks what fits: a color sweep for title cards, a zoom to your camera.</p>
          </div>
        </Group>
        {desktop && (
          <Group id="streaming">
            <div className="card">
              <label>
                Video encoding
                <select
                  disabled={!!phase}
                  value={options.encoder}
                  onChange={(e) => update({ encoder: e.target.value })}
                >
                  <option value="auto">Automatic (recommended)</option>
                  <option value="cpu">Processor</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={options.reconnect}
                  disabled={!!phase}
                  onChange={(e) => update({ reconnect: e.target.checked })}
                />{' '}
                Reconnect after interruptions
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={!!options.continuity}
                  disabled={!!phase || options.encoder === 'cpu'}
                  onChange={(e) => update({ continuity: e.target.checked })}
                />{' '}
                Keep primary stream on air if this window crashes
              </label>
              <p>
                A separate program takes over with your screen, camera, microphone and game sound.
                Your recording goes on in a second file. A second stream stops. Needs a graphics
                card that can encode video.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={!!options.stems}
                  disabled={!!phase || options.encoder === 'cpu'}
                  onChange={(e) => update({ stems: e.target.checked })}
                />{' '}
                Separate audio tracks in recordings
              </label>
              <p>
                Adds your microphone, game sound and music as tracks of their own, for editing. The
                first track is still the finished mix.
              </p>
              <div className="check">
                <button onClick={checkSetup} disabled={!!phase}>
                  <ShieldCheck />
                  Check my setup
                </button>
                <p>
                  Tests this PC, your microphone and your camera, and suggests the best quality.
                </p>
              </div>
              <EncoderCheck
                key={options.quality + options.encoder + options.tall}
                options={options}
                disabled={!!phase}
              />
            </div>
          </Group>
        )}
        <Group id="camera">
          <div className="card">
            <label>
              Camera resolution
              <select
                disabled={!!active.camera || !!pending}
                value={options.cameraHeight}
                onChange={(e) => update({ cameraHeight: +e.target.value })}
              >
                {[480, 720, 1080, 2160].map((height) => (
                  <option key={height} value={height}>
                    {height}p
                  </option>
                ))}
              </select>
            </label>
            <label>
              Camera frame rate
              <select
                disabled={!!active.camera || !!pending}
                value={options.cameraFps}
                onChange={(e) => update({ cameraFps: +e.target.value })}
              >
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </label>
            <label>
              {labels.camera}
              <select
                disabled={!!pending}
                value={options.cameraId}
                onChange={(e) =>
                  active.camera && e.target.value
                    ? chooseCamera(e.target.value)
                    : update({ cameraId: e.target.value })
                }
              >
                <option value="">Default</option>
                {camerasIn(devices).map((camera, i) => (
                  <option value={camera.deviceId} key={camera.deviceId}>
                    {cameraName(camera, i)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Background
              <select
                value={options.camBackground}
                onChange={(e) => update({ camBackground: e.target.value })}
              >
                {Object.entries(backgrounds)
                  .filter(([id]) => desktop || !['blur', 'remove'].includes(id))
                  .map(([id, { name }]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            <p>
              {active.camera
                ? 'Camera input · ' + active.resolution
                : 'Camera settings are targets. Digital zoom crops the original picture.'}
            </p>
          </div>
        </Group>
        <Group id="voice">
          <div className="card">
            {['mic'].map((id) => (
              <label key={id}>
                {labels[id]}
                <select
                  disabled={!!active[id] || !!pending}
                  value={options[id + 'Id']}
                  onChange={(e) => update({ [id + 'Id']: e.target.value })}
                >
                  <option value="">Default</option>
                  {devices
                    .filter(
                      (d) => d.deviceId && d.kind === (id === 'mic' ? 'audioinput' : 'videoinput'),
                    )
                    .map((d, i) => (
                      <option value={d.deviceId} key={d.deviceId}>
                        {d.label || labels[id] + ' ' + (i + 1)}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                disabled={!!active.mic || !!pending}
                checked={options.voice}
                onChange={(e) => update({ voice: e.target.checked })}
              />{' '}
              Voice cleanup
            </label>
            {desktop && (
              <label>
                <input
                  type="checkbox"
                  checked={options.voice && !!options.aiNoise}
                  disabled={!!active.mic || !!pending}
                  onChange={(e) =>
                    // Part of voice cleanup, so it cannot work without it.
                    update(e.target.checked ? { aiNoise: true, voice: true } : { aiNoise: false })
                  }
                />{' '}
                AI noise suppression · RNNoise
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={!options.nativeMic && options.voice && options.autoGain}
                disabled={options.nativeMic || !options.voice || !!active.mic || !!pending}
                onChange={(e) => update({ autoGain: e.target.checked })}
              />
              Automatic microphone gain
            </label>
            {!options.voice && (
              <p>
                Voice cleanup is off, so nothing takes out noise or echo, or evens out your volume.
              </p>
            )}
            {active.mic && (
              <p>Turn your microphone off under Sources to change the choices above.</p>
            )}
            <label>
              <input
                type="checkbox"
                checked={options.duck}
                onChange={(e) => update({ duck: e.target.checked })}
              />
              Lower game audio while speaking
            </label>
            <p>
              Turn a source off to change its device. Voice cleanup can reduce noise and sound this
              PC plays from your mic. If your mic still picks up your own stream while live, it is
              muted. Turn voice cleanup off to play music into the mic.
            </p>
          </div>
          <div className="card">
            <DeviceCheck
              desktop={desktop}
              settings={settings}
              options={options}
              disabled={!!(phase || active.camera || active.mic || pending)}
            />
          </div>
        </Group>
        <Group id="layout">
          <div className="card">
            <p>
              {options.tall
                ? 'In a tall picture, choose where you are under Camera, Frame in the Controls.'
                : 'With your screen and camera both on, drag the camera or pick a corner.'}
            </p>
            {!options.tall && (
              <>
                <div className="corners">
                  {corners.map((name, i) => {
                    const x = i % 2,
                      y = Math.floor(i / 2)
                    return (
                      <button
                        key={name}
                        aria-label={name}
                        aria-pressed={x === options.x && y === options.y}
                        onClick={() => update({ x, y })}
                      >
                        <b style={{ [x ? 'right' : 'left']: 8, [y ? 'bottom' : 'top']: 7 }} />
                      </button>
                    )
                  })}
                </div>
                <div className="row">
                  {['Circle', 'Square', 'Wide'].map((shape) => (
                    <button
                      key={shape}
                      aria-pressed={options.shape === shape}
                      onClick={() => update({ shape })}
                    >
                      {shape}
                    </button>
                  ))}
                </div>
                <input
                  aria-label="Camera size"
                  type="range"
                  min="100"
                  max="480"
                  value={options.size}
                  style={{ '--level': (options.size - 100) / 3.8 + '%' }}
                  onChange={(e) => update({ size: +e.target.value })}
                />
              </>
            )}
            <label>
              <input
                type="checkbox"
                checked={options.mirror}
                onChange={(e) => update({ mirror: e.target.checked })}
              />{' '}
              Mirror camera
            </label>
          </div>
        </Group>
        <Group id="privacy">
          <div className="card">
            <label>
              <input
                type="checkbox"
                checked={options.hideSelf}
                onChange={(e) => update({ hideSelf: e.target.checked })}
              />
              Hide Vopicast from viewers
            </label>
            <p>
              While you share a screen, this window is left out of the picture. Screenshots leave it
              out too.
            </p>
            <label>
              <input
                type="checkbox"
                checked={options.gameGuard}
                onChange={(e) => update({ gameGuard: e.target.checked })}
              />
              Hide my desktop when my game closes
            </label>
            <p>
              While you are live with your whole screen shared, viewers see your break scene
              instead.
            </p>
            {desktop?.assistant && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={options.freeHands}
                    onChange={(e) => update({ freeHands: e.target.checked })}
                  />
                  Let the assistant act without asking
                </label>
                <p>
                  It still asks before going live, ending a stream, deleting a scene, or letting
                  viewers see or hear something new.
                </p>
              </>
            )}
          </div>
        </Group>
        {desktop && (
          <>
            <Group id="keys">
              <div className="card">
                <label>
                  <input
                    type="checkbox"
                    checked={options.hotkeys}
                    onChange={(e) => update({ hotkeys: e.target.checked })}
                  />{' '}
                  Control Vopicast from inside other apps
                </label>
                <p>
                  Hold Ctrl + Shift and press F with the number on the scene, such as F5 for scene
                  5. Ctrl + Shift + F10 mutes or unmutes your microphone, F11 saves a clip, and F12
                  zooms in on your mouse so viewers can read.
                  {!!blocked.length &&
                    ' Used by another app: ' +
                      blocked.map((k) => k.split('+').pop()).join(', ') +
                      '.'}
                </p>
              </div>
            </Group>
            <Group id="advanced">
              <div className="card">
                <p>New options that are off by default. Try them in a short recording first.</p>
                {desktop.micStart && (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!options.nativeMic}
                        disabled={!!active.mic || !!pending}
                        onChange={(e) => update({ nativeMic: e.target.checked })}
                      />{' '}
                      Native Windows mic · WASAPI
                    </label>
                    <p>
                      Records your chosen microphone straight from Windows. Use headphones, because
                      echo cancellation and automatic gain are off.
                    </p>
                  </>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={!!options.d3d}
                    disabled={!!phase}
                    onChange={(e) => update({ d3d: e.target.checked })}
                  />{' '}
                  Direct3D 11 · screen and camera mix
                </label>
                <p>Combines camera and screen on the graphics card in wide layouts where it can.</p>
                {desktop.inventory && <WindowsDevices desktop={desktop} refresh={refresh} />}
              </div>
            </Group>
            <Group id="about">
              <div className="card">
                <About {...{ desktop, options, update }} />
              </div>
            </Group>
          </>
        )}
      </div>
      <button
        className="close"
        aria-label="Close settings"
        onClick={() => settings.current.close()}
      >
        <X />
      </button>
    </dialog>
  )
}
