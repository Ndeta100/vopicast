import { useEffect, useState } from 'react'

export function About({ desktop, options, update }) {
  const [version, setVersion] = useState('')
  useEffect(() => {
    desktop.about().then((about) => setVersion(about.version))
  }, [desktop])
  return (
    <>
      <h3>About Vopicast {version}</h3>
      <label>
        <input
          type="checkbox"
          checked={options.updates}
          onChange={(e) => update({ updates: e.target.checked })}
        />
        Tell me about new versions
      </label>
      <p>
        Free and open source, made by Vopiqo. Problems are written to a file on this PC and never
        sent.
      </p>
      <div className="row">
        <button onClick={() => desktop.openLog()}>Show problem log</button>
        <button onClick={() => desktop.platformPage('report')}>Report a problem</button>
        <button onClick={() => desktop.platformPage('source')}>Source code</button>
      </div>
    </>
  )
}
