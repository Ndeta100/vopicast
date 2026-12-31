import { useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, Plus, Radio, TriangleAlert, X } from 'lucide-react'
import { hardwareReady } from '../media/engine.mjs'
import { findLayout } from '../media/layouts.mjs'
import { platforms, platformFor, preflight, tallOn, upload } from '../media/platforms.mjs'
import { fills, isWide } from '../media/scene.mjs'
import { pictureOf } from '../studio/options.mjs'
import { blank, Destination, serverOf, wayOf } from './Destination'
import { Segments } from './Segments'

const names = Object.entries(platforms).map(([id, { name }]) => ({ id, name }))

export function StreamDialog({
  dialog,
  desktop,
  start,
  scenes,
  scene,
  options,
  update,
  active,
  volume,
  toggle,
  pending,
  recording,
  music,
  youtube,
  twitch,
  openDetails,
  sources,
  setScene,
  setTall,
  checkSetup,
}) {
  const [servers, setServers] = useState([])
  const [error, setError] = useState('')
  const [fix, setFix] = useState('')
  const [first, setFirst] = useState({ ...blank, platform: 'twitch' })
  const [second, setSecond] = useState(blank)
  const [preparing, setPreparing] = useState('')
  const submitting = useRef(false)
  useEffect(() => {
    desktop
      ?.servers()
      .then((known) => {
        setServers(known)
        const [last = ''] = known
        const platform = options.tall ? 'tiktok' : platformFor(last)
        setFirst({ ...blank, platform, address: ['custom', 'kick'].includes(platform) ? last : '' })
      })
      .catch(() => setError('Your saved keys could not be read.'))
  }, [desktop])

  const accounts = { youtube, twitch, servers }
  const change = (set) => (patch) => {
    setError('')
    set((now) => ({ ...now, ...patch }))
  }
  const places = second.platform ? [first, second] : [first]
  const wanted = names.filter(({ id }) => id !== first.platform)
  // Anything else than a known platform takes the picture as it is.
  const tallFor = (place) => tallOn(place.platform, options, place === first)
  const split = !!second.platform && tallFor(second) !== options.tall
  const { screen } = sources.media.current
  const checks = preflight({
    active,
    scene,
    sceneName: scenes[scene],
    micLevel: volume('mic'),
    soundLevel: volume('screen'),
    music,
    layout: findLayout(options, scene),
    platform: first.platform,
    tall: options.tall,
    kind: options.kind,
    gameOpen: sources.gameOpen,
    soundState: sources.soundState,
    whole: screen?.whole,
    small: isWide(screen) && !fills(options, screen),
  })
  function reshape(tall) {
    if (!setTall(tall)) setError('Stop your recording first. Then the picture can change shape.')
  }
  const known = (id) =>
    ['custom', 'kick'].includes(id)
      ? (servers.find((server) => platformFor(server) === id) ?? '')
      : ''
  function choose(id) {
    setError('')
    setFirst({ ...blank, platform: id, address: known(id) })
    if (second.platform === id) setSecond(blank)
    if (id !== 'custom' && !platforms[id].either) reshape(!!platforms[id].tall)
  }
  const fixes = {
    tall: ['Make it tall', () => reshape(true)],
    wide: ['Make it wide', () => reshape(false)],
    mic: ['Turn on', () => toggle('mic')],
    sound: ['Turn on', () => sources.setSound(true)],
    allSound: ['Share all sound', () => sources.chooseSound(false)],
    fill: ['Fill', () => update({ fill: true, screenSides: null })],
    intro: ['Start with “' + scenes.intro + '”', () => setScene('intro')],
  }
  async function forget(server) {
    try {
      await desktop.forget(server)
      setServers(servers.filter((item) => item !== server))
    } catch {
      setError('Could not remove the saved key.')
    }
  }

  // Resolves to what the stream needs, or to a note that says what is missing.
  async function prepare(place, slot, fields) {
    const { platform } = place
    const { name, maxKbps } = platforms[platform]
    const server = serverOf(place)
    const way = wayOf(place, accounts)
    const common = { live: true, platform, server, maxKbps, tall: tallFor(place) }
    if (way === 'youtube' || way === 'twitch') {
      if (!accounts[way].channel) return { note: `Sign in with ${name} first.` }
      setPreparing(name)
      const result = await accounts[way].prepare()
      if (!result.ok) return { note: result.note, fix: result.fix && way }
      return { ...common, [way]: true }
    }
    if (way === 'saved') return { ...common, key: '', saved: true }
    const key = fields['secret' + slot]?.value.trim() || ''
    if (fields['remember' + slot]?.checked) {
      try {
        await desktop.save({ server, key })
        setServers((now) => [server, ...now.filter((item) => item !== server)])
      } catch {
        return { note: `Could not save the ${name} key. Check it, or untick Remember.` }
      }
    }
    return { ...common, key, saved: false }
  }
  async function submit(e) {
    e.preventDefault()
    // A double click must not set up two streams.
    if (submitting.current) return
    submitting.current = true
    await begin(e.target.elements).finally(() => (submitting.current = false))
  }
  async function begin(fields) {
    setError('')
    setFix('')
    if (places.length > 1) {
      const { width, fps, rate } = pictureOf(options)
      if (options.encoder === 'cpu' || !(await hardwareReady(width, fps, rate * 1000)))
        return setError(
          'Two platforms at once need a graphics card that encodes video. Choose one platform.',
        )
    }
    const ready = []
    // YouTube comes last, so no empty stream is left there when the other one is not ready.
    const turns = places.map((place, i) => ({ place, i }))
    turns.sort((a, b) => (a.place.platform === 'youtube') - (b.place.platform === 'youtube'))
    for (const { place, i } of turns) {
      const result = await prepare(place, i ? '2' : '', fields)
      if (result.note) {
        setPreparing('')
        setFix(result.fix || '')
        return setError(result.note)
      }
      ready[i] = result
    }
    setPreparing('')
    // Closed while waiting, so the person changed their mind.
    if (!dialog.current.open) {
      if (ready.some((item) => item.youtube)) youtube.cancel()
      return
    }
    dialog.current.close()
    ready.forEach((item, i) => start({ ...item, second: i === 1 }))
  }
  const shared = {
    ...{ accounts, desktop, forget, options, update, openDetails },
  }
  const signedOut = places.some((place) => {
    const way = wayOf(place, accounts)
    return accounts[way] && way !== 'saved' && !accounts[way].channel
  })
  return (
    <dialog
      ref={dialog}
      className="stream"
      data-platform={first.platform}
      data-second={second.platform || undefined}
      onClose={(e) => {
        e.target.querySelector('form')?.reset()
        setError('')
        for (const set of [setFirst, setSecond])
          set((now) => ({ ...now, changing: false, byKey: false }))
      }}
    >
      <h2>Go live</h2>
      {desktop && (
        <button type="button" className="link checkSetup" onClick={checkSetup}>
          Check my setup first
        </button>
      )}
      {desktop ? (
        <form autoComplete="off" onSubmit={submit}>
          <Segments
            className="platforms"
            label="Platform"
            items={names}
            value={first.platform}
            choose={choose}
          />
          <div className="body" key={first.platform + wayOf(first, accounts)}>
            <Destination {...shared} place={first} set={change(setFirst)} slot="" />
          </div>
          {second.platform ? (
            <div className="also">
              <div className="line">
                <h3>Also on {platforms[second.platform].name}</h3>
                <button
                  type="button"
                  aria-label="Remove second platform"
                  onClick={() => setSecond(blank)}
                >
                  <X />
                </button>
              </div>
              <Segments
                className="platforms"
                label="Second platform"
                items={wanted}
                value={second.platform}
                choose={(id) => setSecond({ ...blank, platform: id, address: known(id) })}
              />
              <div className="body" key={second.platform + wayOf(second, accounts)}>
                <Destination {...shared} place={second} set={change(setSecond)} slot="2" />
              </div>
              {split && (
                <p className="help">
                  {platforms[second.platform].name} gets its own {options.tall ? 'wide' : 'upright'}{' '}
                  picture. You keep seeing the {options.tall ? 'upright' : 'wide'} one.
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="quiet more"
              onClick={() => {
                const { id } = wanted.find(({ id }) => id === 'tiktok') ?? wanted[0]
                setSecond({ ...blank, platform: id })
              }}
            >
              <Plus />
              Stream to a second platform too
            </button>
          )}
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
            <button type="button" onClick={() => desktop.platformPage(fix)}>
              <ExternalLink />
              Open {platforms[fix].name}
            </button>
          )}
          <p className="help">
            Viewers may see you as soon as you start. If you open your stream page on this PC, keep
            it muted.
          </p>
          <div className="foot">
            <small>
              {pictureOf(options).quality} · needs {upload(places, options)} Mbps upload
            </small>
            <button type="button" onClick={() => dialog.current.close()}>
              Cancel
            </button>
            <button
              disabled={!!preparing || signedOut}
              className={'primary' + (preparing ? ' busy' : '')}
            >
              <Radio />
              {preparing ? `Setting up ${preparing}…` : 'Start stream'}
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
