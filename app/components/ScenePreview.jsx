import { useEffect, useRef } from 'react'
import { frameOf } from '../media/frame.mjs'
import { findLayout, sourcesOf } from '../media/layouts.mjs'
import { samples } from '../media/samples.mjs'
import { isCard, paint, sceneMoves } from '../media/scene.mjs'
import { useVisible } from '../studio/useVisible'

export function ScenePreview({
  id,
  options,
  media,
  active,
  sharp = 1,
  complete,
  lively,
  pictures,
}) {
  const ref = useRef(null)
  const visible = useVisible()
  const { w, h } = frameOf(options)
  // Drawings show the layout until something real can.
  const layout = findLayout(options, id)
  const real = layout
    ? sourcesOf(layout).some((source) => active[source])
    : id === 'camera' || id === 'screen'
      ? active[id]
      : active.camera || active.screen
  useEffect(() => {
    if (!visible) return
    const ctx = ref.current.getContext('2d')
    ctx.setTransform(sharp / 4, 0, 0, sharp / 4, 0, 0)
    const pictures = () => {
      // The editor also shows what is off, so everything can be placed.
      if (complete) return { ...samples(options.kind), ...media.current }
      return real || isCard(id) ? media.current : samples(options.kind)
    }
    const draw = () =>
      paint(ctx, pictures(), {
        ...options,
        scene: id,
        resting: !lively,
      })
    draw()
    if (lively && sceneMoves({ ...options, scene: id })) {
      const handle = setInterval(draw, 40)
      return () => clearInterval(handle)
    }
    if (real && !isCard(id)) {
      const handle = setInterval(draw, 600)
      return () => clearInterval(handle)
    }
  }, [active, real, id, media, options, visible, pictures])
  return <canvas aria-hidden="true" ref={ref} width={(w / 4) * sharp} height={(h / 4) * sharp} />
}
