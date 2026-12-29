import { useEffect, useState } from 'react'

// After the window broke during a stream. The broadcaster sends the real picture meanwhile. If even
// that is not possible, viewers see a quiet standby picture for a minute.
export function Standby({ hold: first, desktop, outputs, picture, dismiss }) {
  const [hold, setHold] = useState(first)
  const [now, setNow] = useState(Date.now)
  const [starting, setStarting] = useState(false)
  const remaining = hold.until && Math.max(0, Math.ceil((hold.until - now) / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    const forget = desktop.subscribe((event) => {
      if (event.type === 'hold') setHold(event.hold)
      if (event.kind === 'live' && ['finished', 'sending'].includes(event.type)) dismiss()
    })
    return () => {
      clearInterval(timer)
      forget()
    }
  }, [])
  useEffect(() => {
    if (remaining === 0) dismiss()
    if (outputs.live === 'Starting') setStarting(true)
    if (!outputs.live && starting) setStarting(false)
  }, [remaining, outputs.live])
  const compatible = hold.width === picture.width && hold.fps === picture.fps
  return (
    <div className="liveCheck standby" role="alertdialog" aria-labelledby="standby">
      <b id="standby">{hold.until ? `Live on standby · ${remaining}s` : 'You are still live'}</b>
      <p>
        {hold.until
          ? 'The studio restarted. Viewers see a silent standby picture.'
          : 'This window had a problem and restarted. Viewers did not lose your stream: they still see your scene and hear you.' +
            (hold.recording ? ' Your recording goes on in a second file.' : '')}
      </p>
      <p>
        {!compatible
          ? 'The picture size changed. End this stream and start again.'
          : hold.until
            ? 'Resume with the scene shown here. Turn on your sources when ready.'
            : 'Take your time. Share your screen and choose a scene here, then resume. Turn your camera on after that, because it is still in use.'}
      </p>
      <div className="row">
        <button
          onClick={async () => {
            outputs.stop('live')
            await Promise.all(['live', 'record'].map(desktop.finish))
            dismiss()
          }}
        >
          End broadcast
        </button>
        <button
          className="primary"
          disabled={!compatible || !!outputs.live || starting}
          onClick={() => {
            outputs.start({
              live: true,
              resume: true,
              platform: hold.platform || 'custom',
              maxKbps: hold.kbps,
            })
          }}
        >
          Resume broadcast
        </button>
      </div>
    </div>
  )
}
