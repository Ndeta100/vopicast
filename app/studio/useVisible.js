import { createContext, useContext, useEffect, useState } from 'react'

// False while the window is minimized. Small previews and meters rest then; the stream does not.
export const Visible = createContext(true)
export const useVisible = () => useContext(Visible)

export function useWindowVisible(desktop) {
  const [visible, setVisible] = useState(true)
  useEffect(() => desktop?.onVisible(setVisible), [desktop])
  return visible
}
