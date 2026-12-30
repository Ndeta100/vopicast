// The screen as converted by the Windows helper, which keeps the detail in HDR games that ordinary
// capture cuts off to white. Turns its pictures into a normal video track.
export async function followScreen(desktop, fps, { onTrack, onClosed, onGame }) {
  if (!desktop?.follow || typeof MediaStreamTrackGenerator === 'undefined') return null
  let track,
    writer,
    run = 0,
    answered
  const early = []
  const answer = new Promise((resolve) => (answered = resolve))

  function show({ data: frame, source }) {
    if (source !== window || !(frame instanceof VideoFrame)) return
    if (!track) {
      track = new MediaStreamTrackGenerator({ kind: 'video' })
      writer = track.writable.getWriter()
      onTrack(track).finally(answered)
    }
    // Drop a picture when the last one is still waiting, instead of falling behind.
    if (writer.desiredSize > 0)
      writer.write(new VideoFrame(frame, { timestamp: performance.now() * 1000 })).catch(() => {})
    frame.close()
  }
  function hear(message) {
    if (!run) return early.push(message)
    if (message.run !== run) return
    if (message.kind === 'sdr' || message.kind === 'failed') answered()
    if (message.kind === 'game') onGame(message.detail === 'open')
    // Without a converted picture the ordinary capture notices this itself.
    if (message.kind === 'closed' && (track || message.detail === 'unplugged')) onClosed()
  }
  window.addEventListener('message', show)
  const forget = desktop.onHelper(hear)
  function stop() {
    window.removeEventListener('message', show)
    forget()
    desktop.leave(run)
    track?.stop()
  }
  run = await desktop.follow(fps).catch(() => 0)
  if (!run) {
    stop()
    return null
  }
  early.splice(0).forEach(hear)
  // Usually a third of a second. A window that shows nothing yet must not hold everything up.
  await Promise.race([answer, new Promise((resolve) => setTimeout(resolve, 1500))])
  return { stop }
}
