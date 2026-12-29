export function Toast({ message, offer, download, dismiss }) {
  if (!message) return null
  return (
    <div className="toast" role="status">
      {message}
      {download && (
        <a href={download} download="Vopicast.webm">
          Save recording
        </a>
      )}
      {offer && (
        <button
          className="primary"
          onClick={() => {
            dismiss()
            offer.run()
          }}
        >
          {offer.label}
        </button>
      )}
      <button aria-label="Dismiss message" onClick={dismiss}>
        {offer ? 'Not now' : 'OK'}
      </button>
    </div>
  )
}
