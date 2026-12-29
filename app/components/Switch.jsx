// A tick box with one line under it that says what it does.
export function Switch({ checked, change, disabled, children, note }) {
  return (
    <label className="choice">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => change(e.target.checked)}
      />
      <span>
        {children}
        {note && <small>{note}</small>}
      </span>
    </label>
  )
}
