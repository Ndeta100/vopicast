import { useEffect, useRef, useState } from 'react'

const typing = (e) =>
  /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range'

// Keys 1 to 9 in the window, and Ctrl+Shift+F1 to F12 inside other apps.
export function useShortcuts({
  order,
  desktop,
  enabled,
  available,
  selectScene,
  toggleMute,
  saveClip,
  zoomToRead,
  leaveFocus,
}) {
  const [blocked, setBlocked] = useState([])
  const command = useRef(null)
  const choose = (number) => {
    const id = order[number - 1]
    if (id && available(id)) selectScene(id)
  }
  command.current = (action) =>
    action === 'mic'
      ? toggleMute()
      : action === 'clip'
        ? saveClip()
        : action === 'read'
          ? zoomToRead()
          : choose(Number(action.split(':')[1]))

  useEffect(() => {
    desktop
      ?.shortcuts(enabled)
      .then(setBlocked)
      .catch(() => {})
  }, [desktop, enabled])
  useEffect(() => desktop?.onShortcut((action) => command.current(action)), [desktop])
  useEffect(() => {
    function press(e) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') leaveFocus()
      if (/^[1-9]$/.test(e.key)) choose(Number(e.key))
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })
  return blocked
}
