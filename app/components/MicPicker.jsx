import { micChoices } from '../media/microphones.mjs'

// Every microphone by name. It also works while one is on, and the sound switches over at once.
export function MicPicker({ sources, options, disabled }) {
  const { choices, standard } = micChoices(sources.devices, options.micId, sources.mic)
  return (
    <select
      aria-label="Which microphone"
      disabled={disabled || !!sources.pending}
      value={options.micId}
      onChange={(e) => sources.chooseMic(e.target.value)}
    >
      <option value="">{standard}</option>
      {choices.map(({ deviceId, name }) => (
        <option value={deviceId} key={deviceId}>
          {name}
        </option>
      ))}
    </select>
  )
}
