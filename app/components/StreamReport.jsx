import { useState } from 'react'
import { Check, Copy, Lightbulb, X } from 'lucide-react'
import { review } from '../studio/report.mjs'

const SHOWN = 6

export function StreamReport({ report, dialog }) {
  const [copied, setCopied] = useState(false)
  const close = () => dialog.current.close()
  const seen = report.last && review(report.last)
  return (
    <dialog
      ref={dialog}
      className="report"
      aria-labelledby="report-title"
      onClose={() => setCopied(false)}
    >
      {seen && (
        <>
          <div className="line">
            <h2 id="report-title">{seen.title}</h2>
            <button className="icon" aria-label="Close report" onClick={close}>
              <X />
            </button>
          </div>
          <p>
            {seen.failed ||
              new Date(seen.began).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}
          </p>
          <dl>
            {seen.facts.map(({ name, text, state }) => (
              <div key={name} data-is={state}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          {seen.moments.length ? (
            <ol>
              {seen.moments.slice(0, SHOWN).map(({ at, text, kind }, i) => (
                <li key={i} data-is={kind}>
                  <time>{at}</time>
                  {text}
                </li>
              ))}
              {seen.moments.length + seen.more > SHOWN && (
                <li>
                  <time />
                  and {seen.moments.length + seen.more - SHOWN} more
                </li>
              )}
            </ol>
          ) : (
            <div className="steady">
              <Check />
              No interruptions
            </div>
          )}
          {!!seen.advices.length && (
            <div className="advice">
              <Lightbulb />
              <div>
                <b>Next time</b>
                {seen.advices.length > 1 ? (
                  <ul>
                    {seen.advices.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                ) : (
                  seen.advice
                )}
              </div>
            </div>
          )}
          <div className="foot">
            <small>Kept only on this PC.</small>
            <button
              onClick={() => {
                report.copy()
                setCopied(true)
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy report'}
            </button>
            <button className="primary" onClick={close}>
              Done
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
