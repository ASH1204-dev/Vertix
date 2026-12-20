import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Flip, gsap } from '../features/flip'
import { usePreferences } from '../hooks/Preferences'
import { useGlide } from '../hooks/motion'
import { useMedia } from '../hooks/useMedia'
import { useExperience } from '../hooks/experience'

export const categories = ['Invoice','Receipt','Contract','Statement','Report'].map(label => ({
  label, message:'Explore the sample ' + label.toLowerCase(),
}))

export function useRegistration(root: RefObject<HTMLElement | null>, category: number, setCategory: (next: number) => void) {
  const pending = useRef(false)
  const { reduced, preferences } = usePreferences()
  useLayoutEffect(() => {
    if (!pending.current) return
    pending.current = false
    if (reduced || preferences.motion === 'subtle' || root.current?.hasAttribute('data-constrained')) return
    const from = root.current?.querySelector<HTMLElement>('[aria-selected=true] .mark')
    const to = root.current?.querySelector<HTMLElement>('[role=tabpanel]:not([hidden]) [data-destination]')
    if (!from || !to) return
    const start = from.getBoundingClientRect()
    const end = to.getBoundingClientRect()
    if (!visible(start)) return
    const target = visible(end) ? to : root.current?.querySelector<HTMLElement>('.index-slot')
    const finish = target === to ? end : target?.getBoundingClientRect()
    if (!target || !finish || !visible(finish)) return

    // Both marks are fixed in viewport coordinates. Cache their geometry once.
    const proxy = from.cloneNode(true) as HTMLElement
    proxy.classList.add('registration-transfer')
    proxy.style.left = start.left+'px'
    proxy.style.top = start.top+'px'
    document.body.append(proxy)
    const origin = Flip.getState(proxy, { simple:true })
    proxy.style.left = finish.left+'px'
    proxy.style.top = finish.top+'px'
    target.style.visibility = 'hidden'
    function settle() {
      proxy.remove()
      target?.style.removeProperty('visibility')
    }
    const flight = Flip.from(origin, { simple:true, duration: .38, ease: 'power3.inOut', onComplete: settle })
    const stop = () => { flight.kill(); settle() }
    window.addEventListener('scroll', stop, { once:true })
    window.addEventListener('resize', stop, { once:true })
    return () => {
      stop()
      window.removeEventListener('scroll', stop)
      window.removeEventListener('resize', stop)
    }
  }, [root, category, reduced, preferences.motion])
  return (next: number) => {
    if (category === next) return
    pending.current = true
    setCategory(next)
  }
}

function visible(rect: DOMRect) {
  return rect.width && rect.top >= 0 && rect.bottom <= innerHeight
}

type TabProps = { index: number; selected: boolean; choose: (index: number) => void }

// A tab owns its own motion. Pointer and selection changes on other tabs cannot
// retarget an in-flight tween or change the pose of an untouched face.
function ArchiveTab({ index, selected, choose }: TabProps) {
  const { label, message } = categories[index]
  const face = useRef<HTMLSpanElement>(null)
  const sakura = useExperience() === 'sakura'
  const { reduced, preferences } = usePreferences()
  const fine = useMedia('(hover: hover) and (pointer: fine)')
  const [hover, setHover] = useState(false)
  const [pressed, setPressed] = useState(false)
  const lifted = fine && hover
  const subtle = preferences.motion === 'subtle'

  useLayoutEffect(() => {
    const node = face.current!
    if (reduced) {
      gsap.set(node, { clearProps:'transform' })
      return
    }
    const y = pressed ? -1 : lifted ? -6 : selected ? (sakura ? -5 : -3) : 0
    const tween = gsap.to(node, {
      y: subtle ? y * .5 : y,
      scale: pressed ? .985 : lifted && !subtle ? 1.01 : 1,
      duration: pressed ? .09 : .3, ease: 'power3.out', overwrite: 'auto',
    })
    return () => { tween.kill() }
  }, [reduced, selected, subtle, lifted, pressed, sakura])

  function release() { setHover(false); setPressed(false) }
  useLayoutEffect(() => {
    if (!hover && !pressed) return
    window.addEventListener('blur', release)
    return () => window.removeEventListener('blur', release)
  }, [hover, pressed])

  return <button type="button" role="tab" id={'index-' + index}
    aria-controls={'archive-' + index} aria-selected={selected} aria-description={message}
    tabIndex={selected ? 0 : -1} onClick={() => choose(index)}
    onKeyDown={event => {
      const last = categories.length - 1
      const targets: Record<string, number> = {
        ArrowLeft: index === 0 ? last : index - 1, ArrowRight: index === last ? 0 : index + 1, Home: 0, End: last,
      }
      if (Object.hasOwn(targets, event.key)) {
        event.preventDefault()
        document.getElementById('index-' + targets[event.key])?.focus()
      }
      if (event.key === ' ' || event.key === 'Enter') setPressed(true)
    }}
    onKeyUp={() => setPressed(false)} onBlur={() => setPressed(false)}
    onPointerEnter={event => setHover(event.pointerType !== 'touch')}
    onPointerDown={event => { if (event.button === 0) setPressed(true) }}
    onPointerUp={() => setPressed(false)} onPointerLeave={release} onPointerCancel={release}>
    <span className="tab-entry"><span className="tab-face" ref={face}>
      <svg className="tab-stock" aria-hidden="true" viewBox="0 0 160 62" preserveAspectRatio="none">
        <path d={sakura ? 'M-5 104L10 16Q12 2 25 2H135Q148 2 151 16L166 104Z' : 'M1 104V13Q1 2 11 2H136Q143 2 147 11L159 40V104Z'}/>
      </svg>
      <span className="tab-paper"><span className={'mark mark-' + index} aria-hidden="true" />{label}</span>
    </span></span>
  </button>
}

export function ArchiveTabs({ selected, choose }: { selected: number; choose: (index: number) => void }) {
  const track = useGlide(selected,true)
  return <div className="index">
    <div ref={track} role="tablist" aria-label="Document categories" className="tab-bank">
      {categories.map(({ label }, index) =>
        <ArchiveTab key={label} index={index} selected={selected === index} choose={choose} />)}
      <i aria-hidden="true" />
    </div>
    <span className="index-slot" aria-hidden="true" />
    <span className="sr-only" role="status">{categories[selected].message}</span>
  </div>
}
