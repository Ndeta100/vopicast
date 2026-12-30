// The camera's own controls. Each camera offers different ones, and many offer none.
const wanted = [
  {
    mode: 'exposureMode',
    name: 'Exposure',
    values: [
      ['exposureTime', 'Exposure time'],
      ['exposureCompensation', 'Exposure', 'auto'],
    ],
  },
  {
    mode: 'whiteBalanceMode',
    name: 'White balance',
    values: [['colorTemperature', 'Temperature']],
  },
  { mode: 'focusMode', name: 'Focus', values: [['focusDistance', 'Focus distance']] },
]
const keys = wanted.flatMap(({ mode, values }) => [mode, ...values.map(([key]) => key)])
const isRange = (range) => Number.isFinite(range?.min) && range.max > range.min

// What this camera can do, ready to show as a switch for automatic and a slider for each value.
// What someone chose counts more than what the camera reports, which can be late or wrong.
export function lensOf(track, saved = {}) {
  const can = track?.getCapabilities?.() ?? {}
  const now = track?.getSettings?.() ?? {}
  return wanted
    .map(({ mode, name, values }) => ({
      mode,
      name,
      auto: !!can[mode]?.includes('continuous'),
      manual: !!can[mode]?.includes('manual'),
      isAuto: (saved[mode] ?? now[mode]) !== 'manual',
      values: values
        .filter(([key]) => isRange(can[key]))
        .map(([key, label, when]) => ({
          key,
          label,
          when: when ?? 'manual',
          min: can[key].min,
          max: can[key].max,
          step: can[key].step || (can[key].max - can[key].min) / 100,
          value: saved[key] ?? now[key] ?? can[key].min,
        })),
    }))
    .filter(({ values, auto, manual }) => values.length && (auto || manual))
}
export function tidyLens(saved) {
  if (!saved || typeof saved !== 'object') return {}
  return Object.fromEntries(
    Object.entries(saved)
      .slice(-8)
      .map(([id, values]) => [
        id,
        Object.fromEntries(
          Object.entries(values ?? {}).filter(
            ([key, value]) =>
              keys.includes(key) &&
              (/Mode$/.test(key)
                ? ['manual', 'continuous'].includes(value)
                : Number.isFinite(value)),
          ),
        ),
      ]),
  )
}
// Everything this camera can decide for itself.
export const automatic = (track) =>
  Object.fromEntries(
    lensOf(track)
      .filter(({ auto }) => auto)
      .flatMap(({ mode, values }) => [
        [mode, 'continuous'],
        ...values.filter(({ when }) => when === 'auto').map(({ key }) => [key, 0]),
      ]),
  )
// Applies one thing at a time. A camera that refuses one of them still gets the others.
export async function applyLens(track, saved = {}) {
  const can = track?.getCapabilities?.() ?? {}
  let worked = true
  for (const { mode, values } of wanted) {
    const set = {}
    if (saved[mode] && can[mode]?.includes(saved[mode])) set[mode] = saved[mode]
    for (const [key, , when] of values)
      if (Number.isFinite(saved[key]) && isRange(can[key]))
        if ((when === 'auto') === (saved[mode] !== 'manual'))
          set[key] = Math.min(can[key].max, Math.max(can[key].min, saved[key]))
    if (!Object.keys(set).length) continue
    await track.applyConstraints({ advanced: [set] }).catch(() => (worked = false))
  }
  return worked
}
