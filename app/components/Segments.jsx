// A row of choices with a highlight that slides to the chosen one.
export function Segments({ label, items, value, choose, disabled, className = '' }) {
  const at = items.findIndex(({ id }) => id === value)
  return (
    <div
      className={'segments ' + className}
      role="group"
      aria-label={label}
      style={{ '--count': items.length, '--at': at }}
    >
      {items.map(({ id, name, Icon, hint }) => (
        <button
          type="button"
          key={id}
          title={hint}
          disabled={disabled}
          aria-pressed={id === value}
          onClick={() => choose(id)}
        >
          {Icon && <Icon />}
          {name}
        </button>
      ))}
    </div>
  )
}
