import { About } from './About'
import { EncoderCheck } from './EncoderCheck'
import { DeviceCheck } from './DeviceCheck'
import { X } from 'lucide-react'
import { corners } from '../studio/options.mjs'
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
  blocked,
}) {
  return (
    <dialog className="settings" ref={settings}>
      <div className="line">
        <h2>Studio settings</h2>
        <button aria-label="Close settings" onClick={() => settings.current.close()}>
          <X />
        </button>
      </div>
      <h3>Appearance</h3>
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
      {desktop && (
        <>
          <h3>Live output</h3>
          <label>
            Video encoding
            <select
              disabled={!!phase}
              value={options.encoder}
              onChange={(e) => update({ encoder: e.target.value })}
            >
              <option value="auto">Graphics card (recommended)</option>
              <option value="cpu">Processor</option>
            </select>
          </label>
          <EncoderCheck
            key={options.quality + options.encoder + options.tall}
            options={options}
            disabled={!!phase}
          />
          <label>
            <input
              type="checkbox"
              checked={options.reconnect}
              disabled={!!phase}
              onChange={(e) => update({ reconnect: e.target.checked })}
            />{' '}
            Reconnect after interruptions
          </label>
        </>
      )}
      <h3>Devices & voice</h3>
      <label>
        Camera resolution
        <select
          disabled={!!active.camera || !!pending}
          value={options.cameraHeight}
          onChange={(e) => update({ cameraHeight: +e.target.value })}
        >
          {[720, 1080, 2160].map((height) => (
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
      <p>
        {active.camera
          ? 'Camera input · ' + active.resolution
          : 'Camera settings are targets. Digital zoom crops the original picture.'}
      </p>
      {['camera', 'mic'].map((id) => (
        <label key={id}>
          {labels[id]}
          <select
            disabled={!!active[id] || !!pending}
            value={options[id + 'Id']}
            onChange={(e) => update({ [id + 'Id']: e.target.value })}
          >
            <option value="">Default</option>
            {devices
              .filter((d) => d.deviceId && d.kind === (id === 'mic' ? 'audioinput' : 'videoinput'))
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
      <label>
        <input
          type="checkbox"
          checked={options.autoGain}
          disabled={!options.voice || !!active.mic || !!pending}
          onChange={(e) => update({ autoGain: e.target.checked })}
        />
        Automatic microphone gain
      </label>
      <label>
        <input
          type="checkbox"
          checked={options.duck}
          onChange={(e) => update({ duck: e.target.checked })}
        />
        Lower game audio while speaking
      </label>
      <p>
        Turn a source off to change its device. Voice cleanup removes noise and everything this PC
        plays from your mic. If your mic still picks up your own stream while live, it is muted.
        Turn voice cleanup off to play music into the mic.
      </p>
      <DeviceCheck
        settings={settings}
        options={options}
        disabled={!!(phase || active.camera || active.mic || pending)}
      />
      <label>
        <input
          type="checkbox"
          checked={options.hideSelf}
          onChange={(e) => update({ hideSelf: e.target.checked })}
        />
        Hide Vopicast from viewers
      </label>
      <p>
        While you share a screen, this window is left out of the picture. Screenshots leave it out
        too.
      </p>
      <label>
        <input
          type="checkbox"
          checked={options.gameGuard}
          onChange={(e) => update({ gameGuard: e.target.checked })}
        />
        Hide my desktop when my game closes
      </label>
      <p>While you are live with your whole screen shared, viewers see your break scene instead.</p>
      <h3>Camera layout</h3>
      <p>
        {options.tall
          ? 'In a tall picture, your camera sits above your screen.'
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
      {desktop && (
        <>
          <h3>Shortcuts while gaming</h3>
          <label>
            <input
              type="checkbox"
              checked={options.hotkeys}
              onChange={(e) => update({ hotkeys: e.target.checked })}
            />{' '}
            Control Vopicast from inside other apps
          </label>
          <p>
            Hold Ctrl + Shift and press F with the number on the scene, such as F5 for scene 5. Ctrl
            + Shift + F10 mutes or unmutes your microphone, and F11 saves a clip.
            {!!blocked.length &&
              ' Used by another app: ' + blocked.map((k) => k.split('+').pop()).join(', ') + '.'}
          </p>
          <About {...{ desktop, options, update }} />
        </>
      )}
      <button className="primary" onClick={() => settings.current.close()}>
        Done
      </button>
    </dialog>
  )
}
