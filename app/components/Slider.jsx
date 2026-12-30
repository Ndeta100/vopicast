// A named slider whose value doubles as the reset button.
export function Slider({
  label,
  name,
  value,
  min,
  max,
  step,
  reset,
  show,
  update,
  resetTo = { [name]: reset },
}) {
  return (
    <div className="cameraZoom">
      <div className="line">
        <label htmlFor={name}>{label}</label>
        <button type="button" onClick={() => update(resetTo)} title="Reset">
          {show(value)}
        </button>
      </div>
      <input
        id={name}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value ?? min}
        style={{ '--level': (((value ?? min) - min) / (max - min)) * 100 + '%' }}
        onChange={(e) => update({ [name]: +e.target.value })}
      />
    </div>
  )
}
