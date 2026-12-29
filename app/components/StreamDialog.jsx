import { findLayout } from '../media/layouts.mjs'
import { fills, isWide } from '../media/scene.mjs'
import { useState, useEffect } from 'react'
import { Check, ExternalLink, KeyRound, Radio, TriangleAlert } from 'lucide-react'
import { TwitchConnect } from './TwitchConnect'
import { YoutubeAccount } from './YoutubeAccount'
import { Segments } from './Segments'
import { pictureOf } from '../studio/options.mjs'
import { platforms, platformFor, preflight } from '../media/platforms.mjs'
export function StreamDialog({
  dialog,
  desktop,
  start,
  scenes,
  scene,
  options,
  update,
  rate,
  active,
  volume,
  toggle,
  pending,
  recording,
  music,
  youtube,
  openDetails,
  sources,
  setScene,
  setTall,
}) {
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [fix, setFix] = useState(false)
  const [connected, setConnected] = useState('')
  const [account, setAccount] = useState(false)
  const [platform, setPlatform] = useState('twitch')
  const [address, setAddress] = useState('')
  const [changing, setChanging] = useState(false)
  const [byKey, setByKey] = useState(false)
  const [preparing, setPreparing] = useState(false)
  useEffect(() => {
    desktop
      ?.server()
      .then((value) => {
        setSaved(value)
        setPlatform(options.tall ? 'tiktok' : platformFor(value))
        if (platformFor(value) === 'custom') setAddress(value)
      })
      .catch(() => setError('Saved destination unavailable'))
  }, [desktop])
  const { name, help, maxKbps, fresh, server: preset } = platforms[platform]
  const server = preset || address.trim()
  const twitch = platform === 'twitch' && account
  const signedIn = platform === 'youtube' && youtube.ready && !byKey
  const hasSaved = !fresh && !!saved && server === saved && !changing
  const { screen } = sources.media.current
  const checks = preflight({
    active,
    scene,
    sceneName: scenes[scene],
    micLevel: volume('mic'),
    soundLevel: volume('screen'),
    music,
    layout: findLayout(options, scene),
    platform,
    tall: options.tall,
    kind: options.kind,
    gameOpen: sources.gameOpen,
    whole: screen?.whole,
    small: isWide(screen) && !fills(options, screen),
  })
  function reshape(tall) {
    if (!setTall(tall)) setError('Stop your recording first. Then the picture can change shape.')
  }
  const fixes = {
    tall: ['Make it tall', () => reshape(true)],
    wide: ['Make it wide', () => reshape(false)],
    mic: ['Turn on', () => toggle('mic')],
    sound: ['Turn on', () => sources.setSound(true)],
    fill: ['Fill', () => update({ fill: true })],
    intro: ['Start with “' + scenes.intro + '”', () => setScene('intro')],
  }
  return (
    <dialog
      ref={dialog}
      className="stream"
      data-platform={platform}
      onClose={(e) => {
        e.target.querySelector('form')?.reset()
        setError('')
        setChanging(false)
        setByKey(false)
      }}
    >
      <h2>Go live</h2>
      {desktop ? (
        <form
          autoComplete="off"
          onSubmit={async (e) => {
            e.preventDefault()
            if (signedIn) {
              setError('')
              setFix(false)
              setPreparing(true)
              const result = await youtube.prepare()
              setPreparing(false)
              if (!result.ok) {
                setFix(!!result.fix)
                return setError(result.note)
              }
              // Closed while waiting, so the person changed their mind.
              if (!dialog.current.open) return youtube.cancel()
              dialog.current.close()
              await start({ live: true, youtube: true, server, platform })
              return
            }
            const key = e.target.elements.secret?.value.trim() || ''
            const useSaved = !twitch && hasSaved && !key
            if (e.target.elements.remember?.checked && key) {
              try {
                setSaved(await desktop.save({ server, key }))
              } catch {
                setError('Could not save the key. Check it, or untick Remember.')
                return
              }
            }
            if (!dialog.current.open) return
            dialog.current.close()
            start({ live: true, key, saved: useSaved, server, twitch, maxKbps, platform })
          }}
        >
          <Segments
            className="platforms"
            label="Platform"
            items={Object.entries(platforms).map(([id, { name }]) => ({ id, name }))}
            value={platform}
            choose={(id) => {
              setPlatform(id)
              setChanging(false)
              setError('')
              setAddress(id === 'custom' && platformFor(saved) === 'custom' ? saved : '')
              if (id !== 'custom') reshape(!!platforms[id].tall)
            }}
          />
          <div className="body" key={platform + signedIn}>
            {twitch ? (
              <TwitchConnect desktop={desktop} connected={connected} setConnected={setConnected} />
            ) : signedIn ? (
              <YoutubeAccount
                {...{ youtube, options, update, openDetails }}
                openPage={desktop.platformPage}
                useKey={() => setByKey(true)}
              />
            ) : (
              <>
                {fresh && (
                  <button type="button" onClick={() => desktop.platformPage(platform)}>
                    <ExternalLink />
                    Open {name} LIVE Center
                  </button>
                )}
                {!preset && (
                  <label>
                    Server URL
                    <input
                      type="url"
                      required
                      pattern="rtmps?://.+"
                      placeholder="rtmps://server.example/live"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </label>
                )}
                {hasSaved ? (
                  <div className="line savedKey">
                    <span>
                      <KeyRound /> Your {preset ? name + ' ' : ''}key is saved
                    </span>
                    <button type="button" onClick={() => setChanging(true)}>
                      Change
                    </button>
                  </div>
                ) : (
                  <>
                    <label>
                      Stream key
                      <input
                        key={platform}
                        name="secret"
                        type="password"
                        autoComplete="off"
                        placeholder="Paste your key"
                        required
                      />
                    </label>
                    <p className="help">{help}</p>
                    {preset && (
                      <button type="button" onClick={() => desktop.platformPage(platform)}>
                        <ExternalLink />
                        Get my key from {name}
                      </button>
                    )}
                    {!fresh && (
                      <label>
                        <input type="checkbox" name="remember" defaultChecked /> Remember on this
                        Windows account
                      </label>
                    )}
                  </>
                )}
                {hasSaved && (
                  <button
                    type="button"
                    className="link"
                    onClick={async () => {
                      try {
                        await desktop.forget()
                        setSaved('')
                        setAddress('')
                      } catch {
                        setError('Could not remove the saved key.')
                      }
                    }}
                  >
                    Forget this key
                  </button>
                )}
              </>
            )}
            {platform === 'youtube' && youtube.ready && byKey && (
              <button type="button" className="link" onClick={() => setByKey(false)}>
                Sign in with YouTube instead
              </button>
            )}
            {platform === 'twitch' && (
              <button type="button" className="link" onClick={() => setAccount(!account)}>
                {account ? 'Use a stream key instead' : 'Advanced: use my own Twitch app'}
              </button>
            )}
          </div>
          <h3>Before you start</h3>
          <ul className="checks">
            {checks.map(({ ok, text, fix }) => (
              <li key={text} className={ok ? '' : 'warn'}>
                <i>{ok ? <Check /> : <TriangleAlert />}</i>
                <span>{text}</span>
                {fix && (
                  <button type="button" disabled={!!pending} onClick={fixes[fix][1]}>
                    {fixes[fix][0]}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!recording && (
            <label>
              <input
                type="checkbox"
                checked={options.keepCopy}
                onChange={(e) => update({ keepCopy: e.target.checked })}
              />{' '}
              Also save a recording on this PC
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          {error && fix && (
            <button type="button" onClick={() => desktop.platformPage('youtube')}>
              <ExternalLink />
              Open YouTube Studio
            </button>
          )}
          <p className="help">
            Viewers may see you as soon as you start. If you open your stream page on this PC, keep
            it muted.
          </p>
          <div className="foot">
            <small>
              {pictureOf(options).quality} · {Math.min(rate, (maxKbps || Infinity) / 1000)} Mbps
            </small>
            <button type="button" onClick={() => dialog.current.close()}>
              Cancel
            </button>
            <button
              disabled={preparing || (twitch && !connected) || (signedIn && !youtube.channel)}
              className={'primary' + (preparing ? ' busy' : '')}
            >
              <Radio />
              {preparing ? 'Setting up YouTube…' : 'Start stream'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>
            Open Start Vopicast.cmd to broadcast. This browser preview supports local recording.
          </p>
          <button onClick={() => dialog.current.close()}>Close</button>
        </>
      )}
    </dialog>
  )
}
