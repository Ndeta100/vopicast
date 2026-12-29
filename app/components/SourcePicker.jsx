import { useEffect, useRef, useState } from 'react'
import { Monitor, AppWindow, X, Search } from 'lucide-react'

export function SourcePicker({ desktop, items, select }) {
  const dialog = useRef(null)
  const sources = items || []
  const [query, setQuery] = useState('')
  const [shots, setShots] = useState([])
  useEffect(() => {
    if (items) {
      setQuery('')
      setShots([])
      dialog.current.showModal()
      desktop
        .thumbnails()
        .then(setShots)
        .catch(() => {})
    }
  }, [items])
  function choose(index) {
    dialog.current.close()
    desktop.choose(index)
    select(index)
  }
  const matches = sources.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))
  return (
    <dialog className="picker" ref={dialog} onCancel={() => choose(-1)}>
      <div className="line">
        <h2>Choose what to share</h2>
        <button aria-label="Close picker" onClick={() => choose(-1)}>
          <X />
        </button>
      </div>
      <p>
        Your feed stays on until you select a source. Keep the chosen window visible to avoid blank
        frames.
      </p>
      <label className="search">
        <Search />
        <input
          placeholder="Find a screen or window"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="choices">
        {matches.map((item) => (
          <button key={item.index} onClick={() => choose(item.index)}>
            <div className="shot">
              {shots[item.index] ? (
                <img src={shots[item.index]} alt="" />
              ) : item.display ? (
                <Monitor />
              ) : (
                <AppWindow />
              )}
            </div>
            <span>{item.name}</span>
          </button>
        ))}
        {!matches.length && <p>No matching sources</p>}
      </div>
      <button onClick={() => choose(-1)}>Cancel</button>
    </dialog>
  )
}
