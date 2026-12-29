import { useEffect, useState } from 'react'
import { defaults, restore } from './options.mjs'

const KEY = 'camera'

export function useOptions() {
  const [options, setOptions] = useState(defaults)
  useEffect(() => {
    try {
      setOptions(restore(JSON.parse(localStorage.getItem(KEY))))
    } catch {}
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(options))
    } catch {}
  }, [options])
  const update = (patch) =>
    setOptions((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }))
  return [options, update]
}
