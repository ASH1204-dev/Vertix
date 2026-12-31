import { useRef, useLayoutEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { createPress } from './focus'
import { Playback } from './Signature'
import { useFilm } from './motion'
import { demoMode, onlineMode } from '../services/workspace'
import './press.css'
import './products.css'

export function Press({ children, busy }: { children: ReactNode; busy: boolean }) {
  const state = useFilm('focus', !busy)
  const { active, playing, bind } = state
  const stage = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = stage.current!
    const press = createPress(node)
    let width=0,height=0,header=0
    let time = active ? 0 : 6750
    function layout() {
      const h=node.querySelector('.press-heading')!.getBoundingClientRect().height
      if(width===node.clientWidth&&height===node.clientHeight&&header===h)return
      width=node.clientWidth
      height=node.clientHeight
      header=h
      press.layout()
      press.frame(time)
    }
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(node)
    observer.observe(node.querySelector('.press-heading')!)
    const stop = active ? bind((p) => press.frame((time = p * 6750))) : undefined
    return () => {
      observer.disconnect()
      stop?.()
    }
  }, [active, bind])
  return (
    <div ref={state.rail} data-runway={active ? 'focus' : undefined}>
      <div className="press-pin">
        <section ref={stage} className="press-stage" aria-label="Document Extraction">
          <div className="press-heading" inert={playing}>
            <h1>
              Make sense of any <em>document.</em>
            </h1>
            <div className="intake-actions">{children}</div>
            <p>
              Drop a PDF, PNG, JPEG{!demoMode && ' or TXT'} · Up to {demoMode ? 25 : onlineMode ? 3 : 10} MB
            </p>
          </div>
          <div className="impressions" aria-hidden="true" />
          <div className="press-footer" inert={playing}>
            <span>Illustrative example</span>
            <a href="#desk-examples">Explore samples ↓</a>
            <Link to="/workspace/documents">Browse files ↗</Link>
          </div>
        </section>
        {!busy && <Playback name="Focus" state={state} />}
      </div>
    </div>
  )
}
