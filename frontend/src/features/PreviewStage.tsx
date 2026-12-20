import { usePointerSurface } from '../hooks/motion'
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

export type ViewOptions = { zoom: number; fit: 'page' | 'width' }

export function PreviewStage({ fit, zoom, aspect, children, tilt }: ViewOptions & { tilt?:boolean; aspect: number; children: ReactNode }) {
  const stage = usePointerSurface<HTMLDivElement>(true, !!tilt && zoom === 100 && fit === 'page')
  const media = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const viewport = stage.current
    const content = media.current
    if (!viewport || !content || !aspect) return
    viewport.scrollTo(0, 0)
    // Measure the available content box after padding and native scrollbars.
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const base = fit === 'width' ? width : Math.min(width, height * aspect)
      content.style.width = base * zoom / 100 + 'px'
    })
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [fit, aspect, zoom, stage])

  return <div ref={stage} className="viewer-stage" data-fit={fit} data-pan={zoom > 100} data-lenis-prevent
    tabIndex={0} role="region" aria-label="Document page">
    <div ref={media} className="preview-media" style={aspect ? { aspectRatio: aspect } : undefined}>
      {children}
    </div>
  </div>
}
