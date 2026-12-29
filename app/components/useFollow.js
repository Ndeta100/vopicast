import { useCallback, useEffect, useRef, useState } from 'react'

const CLOSE = 48
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Glides to the newest line, unless the person scrolled up to read.
export function useFollow(content) {
  const list = useRef(null)
  const following = useRef(true)
  const before = useRef(0)
  const [away, setAway] = useState(false)
  const toEnd = useCallback((glide = true) => {
    const el = list.current
    if (!el?.clientHeight) return
    following.current = true
    setAway(false)
    const left = el.scrollHeight - el.scrollTop - el.clientHeight
    if (left < 1) return
    // A long way would only be a blur.
    const smooth = glide && left < el.clientHeight * 1.5 && !still()
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'instant' })
  }, [])
  useEffect(() => {
    if (following.current) toEnd()
    else setAway(true)
  }, content)
  // Also when the tab opens again or a longer question makes the list shorter.
  const ref = useCallback(
    (el) => {
      list.current = el
      let height = 0
      const watch = new ResizeObserver(() => {
        if (el.clientHeight === height) return
        height = el.clientHeight
        if (following.current) toEnd(false)
      })
      watch.observe(el)
      return () => {
        watch.disconnect()
        list.current = null
      }
    },
    [toEnd],
  )
  const onScroll = useCallback(({ currentTarget: el }) => {
    // A hidden tab reports zero sizes, which says nothing about reading.
    if (!el.clientHeight) return
    const left = el.scrollHeight - el.scrollTop - el.clientHeight
    if (left < CLOSE) {
      following.current = true
      setAway(false)
    } else if (el.scrollTop < before.current - 1) following.current = false
    before.current = el.scrollTop
  }, [])
  return { list: { ref, onScroll }, away, toEnd }
}
