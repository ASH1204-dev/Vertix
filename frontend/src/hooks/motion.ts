import { useLayoutEffect, useRef } from 'react'
import { gsap } from '../features/flip'
import { useExperience } from './experience'
import { usePreferences } from './Preferences'
import { useMedia } from './useMedia'

export function useTiming() {
  const sakura = useExperience() === 'sakura'
  const { reduced, preferences } = usePreferences()
  const subtle = preferences.motion === 'subtle'
  return { sakura, reduced, subtle, duration:reduced ? 0 : subtle ? .16 : sakura ? .38 : .26,
    ease:sakura ? 'power2.inOut' : 'power3.out' }
}

// Move separate edges on one clock, keeping the current pose through interruptions.
export function useGlide(index:number, tabs = false) {
  const group = useRef<HTMLDivElement>(null)
  const pose = useRef({ x:0, end:0, y:0 })
  const { duration, sakura, subtle } = useTiming()
  useLayoutEffect(() => {
    const root = group.current!
    const line = root.querySelector<HTMLElement>(':scope > i')!
    const buttons = root.querySelectorAll('button')
    const button = buttons[index]
    const target = tabs ? button : button.querySelector('span')!
    const current = pose.current
    let flight:gsap.core.Timeline | undefined
    function place(move:boolean) {
      flight?.kill()
      const box = target.getBoundingClientRect()
      const bounds = root.getBoundingClientRect()
      const x = box.left - bounds.left + (tabs ? box.width * (sakura ? .18 : .14) : -2)
      const width = tabs ? box.width * (sakura ? .64 : .7) : box.width + 4
      const end = x + width
      const y = tabs ? box.bottom - bounds.top - (sakura ? 11 : 10) - line.offsetHeight : 0
      if (tabs) line.style.background = getComputedStyle(button).getPropertyValue('--category')
      const max = Math.max(width, current.end - current.x) + Math.min(36, Math.abs(x-current.x) * .27)
      const draw = () => {
        const size = Math.min(max, Math.max(1, current.end-current.x))
        line.style.transform = 'translate(' + ((current.x+current.end-size)/2) + 'px,' + current.y + 'px) scaleX(' + size + ')'
      }
      if (!move || !duration || !current.end || root.closest('[data-constrained]')) {
        Object.assign(current,{x,end,y})
        draw()
        return
      }
      const forward = x > current.x
      const ease = subtle ? 'power2.out' : sakura ? 'back.out(.86)' : 'back.out(.62)'
      const lag = duration * (subtle ? .06 : .19)
      flight = gsap.timeline({ onUpdate:draw, defaults:{ duration,ease } })
        .to(current, { x }, forward ? lag : 0)
        .to(current, { end }, forward ? 0 : lag)
        .to(current, { y, ease:'power2.inOut' }, 0)
    }
    place(true)
    let initial = true
    const observer = new ResizeObserver(() => {
      if (!initial) place(false)
      initial = false
    })
    observer.observe(root)
    buttons.forEach(item => observer.observe(item))
    return () => { observer.disconnect(); flight?.kill() }
  },[index,tabs,duration,sakura,subtle])
  return group
}

// Cache the resting box for each hover and coalesce high-frequency mouse input.
export function usePointerSurface<T extends HTMLElement>(tilt = false, enabled = true) {
  const ref = useRef<T>(null)
  const { duration, subtle, reduced } = useTiming()
  const fine = useMedia('(hover:hover) and (pointer:fine)')
  useLayoutEffect(() => {
    const root = ref.current
    if (!root || !fine || reduced || subtle || !enabled) return
    const surface = tilt ? root.querySelector<HTMLElement>('.preview-media') : root
    if (!surface) return
    const face = surface
    let box:DOMRect | undefined
    let frame = 0
    const controller = new AbortController()
    const options = { passive:true, signal:controller.signal }
    function reset() {
      cancelAnimationFrame(frame)
      if (!box) return
      box = undefined
      face.removeAttribute('data-tracking')
      face.style.setProperty('--mx','0')
      face.style.setProperty('--my','0')
    }
    root.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch' || event.buttons || root.matches(':disabled') || (tilt && root.closest('[data-constrained]'))) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        box ??= root.getBoundingClientRect()
        const unit = gsap.utils.clamp(-1,1)
        face.dataset.tracking = ''
        face.style.setProperty('--mx',String(unit(2*(event.clientX-box.left)/box.width-1)))
        face.style.setProperty('--my',String(unit(2*(event.clientY-box.top)/box.height-1)))
      })
    },options)
    for (const name of ['pointerleave','pointerdown','pointercancel']) root.addEventListener(name,reset,options)
    window.addEventListener('blur',reset,options)
    window.addEventListener('scroll',reset,options)
    window.addEventListener('resize',reset,options)
    return () => { controller.abort(); reset() }
  },[tilt,enabled,fine,reduced,subtle,duration])
  return ref
}
