import { useEffect, useLayoutEffect, useRef } from 'react'
import { animate } from 'animejs'
import { usePreferences } from '../hooks/Preferences'
import { useMedia } from '../hooks/useMedia'
import { Metal, metalProjector } from './Metal'

export function TitaniumV({ documentSelected }: { documentSelected: number }) {
  const { reduced, preferences } = usePreferences()
  const frame = useRef<HTMLDivElement>(null)
  const respond = useRef<() => void>(undefined)
  const fine = useMedia('(hover: hover) and (pointer: fine)')

  useLayoutEffect(() => {
    const element = frame.current
    const sculpture = element?.querySelector<SVGSVGElement>('.titanium-object')
    if (!element || !sculpture) return
    const project = metalProjector(sculpture)
    project(0, 0, -2)

    if (reduced) return

    const motion = { phase: 0, x: 0, y: 0, selection: 0, hover: 0, sweep: 0 }
    const tracks: Record<string, ReturnType<typeof animate>> = {}
    let visible = false
    let intersecting = false
    let raf = 0
    const range = preferences.motion === 'subtle' ? 18 : 31
    const paint = () => {
      const elevation = motion.phase * range + motion.hover * 6 + motion.selection * 8
      const pitch = 2.6 - 5 * motion.phase + motion.x
      const yaw = -4 + 9 * motion.phase + motion.y
      const roll = -4 + 3.8 * motion.phase
      project(pitch, yaw, roll)
      element.style.setProperty('--v-lift', (-elevation) + 'px')

      element.style.setProperty('--v-rotate-y', yaw + 'deg')
      element.style.setProperty('--v-sweep', motion.sweep * 925 + 'px')

      element.style.setProperty('--v-scale', String(1 - .1 * motion.selection))
      element.style.setProperty('--v-aura-x', motion.y * 2.5 + 'px')
      element.style.setProperty('--v-shadow-opacity', String(.43 - .0044 * elevation))
      element.style.setProperty('--v-shadow-scale', String(.94 + .0041 * elevation))
      element.style.setProperty('--v-shadow-x', (-motion.y * .6 + 7 * motion.phase) + 'px')
      element.style.setProperty('--v-aura-y', (-elevation * .78 - motion.x * 2) + 'px')
      element.style.setProperty('--v-aura-opacity', String(.67 + .19 * motion.phase + .08 * motion.hover + .06 * motion.selection))
      element.style.setProperty('--v-specular', (motion.phase * 301 + motion.y * 8 + motion.selection * 252 - 218) + 'px')
      element.style.setProperty('--v-specular-opacity', String(.26 + .25 * motion.phase + .16 * motion.hover + .3 * motion.selection))
    }
    const sweep = (event: PointerEvent) => {
      if (!visible || event.pointerType === 'touch') return
      if (tracks.sweep?.completed === false) return
      tracks.sweep = animate(motion, { sweep: [0, 1], duration: 1390, ease: 'inOutSine' })
    }
    const move = (event: PointerEvent) => {
      if (!visible || event.pointerType === 'touch') return
      cancelAnimationFrame(raf)
      const { clientX, clientY } = event
      raf = requestAnimationFrame(() => {
        const bounds = element.getBoundingClientRect()
        const x = (clientX - bounds.left) / bounds.width - .5
        const y = (clientY - bounds.top) / bounds.height - .5
        tracks.tilt?.cancel()
        tracks.tilt = animate(motion, { x: -y * 13, y: x * 20, hover: 1, duration: 640, ease: 'outQuart' })
      })
    }
    const leave = () => {
      cancelAnimationFrame(raf)
      tracks.tilt?.cancel()
      if (!visible) return
      tracks.tilt = animate(motion, { x: 0, y: 0, hover: 0, duration: 870, ease: 'outQuart' })
    }
    const syncVisibility = () => {
      const next = intersecting && !document.hidden
      if (next === visible) return
      visible = next
      if (!visible) {
        cancelAnimationFrame(raf)
        for (const track of Object.values(tracks)) track.pause()
        return
      }
      if (!tracks.cycle) {
        tracks.cycle = animate(motion, { phase: 1, duration: 3400, ease: 'inOutSine', loop: true, alternate: true, onUpdate: paint })
      } else {
        if (!element.matches(':hover')) {
          tracks.tilt?.cancel()
          delete tracks.tilt
          motion.x = 0
          motion.y = 0
          motion.hover = 0
        }
        for (const track of Object.values(tracks)) if (!track.completed) track.resume()
      }
    }

    respond.current = () => {
      if (!visible) return
      tracks.selection?.cancel()
      tracks.selection = animate(motion, {
        selection: [0, 1], duration: 460, ease: 'inOutSine',
        onComplete: () => {
          tracks.selection = animate(motion, { selection: 0, duration: 620, ease: 'outQuart' })
        },
      })
    }

    paint()
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting
      syncVisibility()
    })
    observer.observe(element)
    document.addEventListener('visibilitychange', syncVisibility)
    if (fine) {
      element.addEventListener('pointerenter', sweep)
      element.addEventListener('pointermove', move)
      element.addEventListener('pointerleave', leave)
    }
    return () => {
      respond.current = undefined
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncVisibility)
      element.removeEventListener('pointerenter', sweep)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(raf)
      for (const track of Object.values(tracks)) track.cancel()
      for (const variable of Array.from(element.style)) if (variable.startsWith('--v-')) element.style.removeProperty(variable)
    }
  }, [fine, preferences.motion, reduced])

  useEffect(() => {
    if (documentSelected) respond.current?.()
  }, [documentSelected])

  return <div className="hero-art">
    <div className="titanium-gallery" ref={frame} role="img" aria-label="A sculpted titanium V floats in soft light">
      <div className="titanium-aura" aria-hidden="true" />
      <div className="titanium-shadow" aria-hidden="true" />
      <div className="suspended-metal" aria-hidden="true">
        <div className="titanium-float"><Metal /></div>
      </div>
    </div>
  </div>
}
