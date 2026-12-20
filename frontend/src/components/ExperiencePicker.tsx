import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createTimeline, svg } from 'animejs'
import { gsap } from '../features/flip'
import { switchExperience, useExperience } from '../hooks/experience'
import { usePreferences } from '../hooks/Preferences'

// Each cut starts at the inside corner and travels clockwise in four cubics.
// Matching the petal topology lets Anime interpolate the exact curves and corners.
const cuts = [
  ['#d43829', '#f2c9cb', 'M17 17 C14.4 19.6 10.1 19.6 7.5 17 C4.9 14.4 4.9 10.1 7.5 7.5 C10.1 4.9 14.4 4.9 17 7.5 C19.6 10.1 19.6 14.4 17 17Z'],
  ['#e5a529', '#e6b5bd', 'M21 19 C21 14 21 9 21 5 C23 7 26 10 28 12 C30 14 33 17 35 19 C31 19 25 19 21 19Z'],
  ['#204f8c', '#d8a1aa', 'M21 21 C26 21 31 21 35 21 C35 24.86 33.43 28.36 30.9 30.9 C28.36 33.43 24.86 35 21 35 C21 30 21 25 21 21Z'],
  ['#212428', '#eab8be', 'M19 29 C19 31 19 33 19 35 C15 35 9 35 5 35 C5 33 5 31 5 29 C9 29 15 29 19 29Z'],
  ['#212428', '#efc4c4', 'M19 21 C19 23 19 25 19 27 C15 27 9 27 5 27 C5 25 5 23 5 21 C9 21 15 21 19 21Z'],
]

function petal(index:number) {
  const angle = index * 2 * Math.PI / 5
  const c = Math.cos(angle), s = Math.sin(angle)
  const point = (x:number, y:number) =>
    (20 + x*c - y*s).toFixed(3) + ' ' + (20 + x*s + y*c).toFixed(3)
  return [
    'M' + point(0,-2.5),
    'C' + point(-3,-4.7), point(-8.4,-12.6), point(-3.25,-16.2),
    'C' + point(-1.9,-17.1), point(-.7,-15.2), point(0,-14.1),
    'C' + point(.75,-15.3), point(1.8,-17.2), point(3.25,-16.2),
    'C' + point(8.4,-12.6), point(3,-4.7), point(0,-2.5) + 'Z',
  ].join(' ')
}
const petals = cuts.map((_,i) => petal(i))

function Emblem({ blossom, lifted }: { blossom:boolean; lifted:boolean }) {
  const { reduced, preferences } = usePreferences()
  const icon = useRef<SVGSVGElement>(null)
  const morph = useRef<ReturnType<typeof createTimeline> | null>(null)
  const first = useRef(true)
  const subtle = preferences.motion === 'subtle'

  useLayoutEffect(() => {
    const node = icon.current!
    const targets = node.querySelectorAll<SVGPathElement>('defs path')
    const track = createTimeline({ autoplay:false, defaults:{ ease:'linear' } })
    node.querySelectorAll<SVGPathElement>('.emblem-cut').forEach((path,i) => {
      track.add(path, { d:svg.morphTo(targets[i], 0), fill:cuts[i][1], duration:400 }, 0)
    })
    track.add(node.querySelector('.filaments')!, { opacity:[0,1], duration:120 }, 280)
    morph.current = track
    first.current = true
    return () => { track.revert() }
  }, [])

  useLayoutEffect(() => {
    const track = morph.current!
    const goal = blossom ? 1 : 0
    // GSAP drives the paused Anime timeline from its current pose on reversal.
    if (first.current || reduced) {
      first.current = false
      track.progress = goal
      return
    }
    const surface = icon.current!
    const squash = subtle ? null : gsap.timeline()
      .to(surface,{scaleX:1.055,scaleY:.9,duration:.07,ease:'power2.in'})
      .to(surface,{scaleX:.96,scaleY:1.075,duration:.13,ease:'power2.out'})
      .to(surface,{scaleX:1,scaleY:1,duration:blossom ? .23 : .17,ease:'back.out(1.4)',clearProps:'transform'})
    const movement = gsap.to(track, {
      progress:goal, duration:(subtle ? .23 : .44) * Math.abs(track.progress - goal), ease:'power2.inOut',
    })
    return () => { movement.kill(); squash?.kill(); gsap.set(surface,{clearProps:'transform'}) }
  }, [blossom, reduced, subtle])

  useLayoutEffect(() => {
    const face = icon.current!.parentElement!
    if (reduced) { gsap.set(face, { clearProps:'transform' }); return }
    const movement = gsap.to(face, {
      y:lifted ? (subtle ? -1 : -2) : 0, scale:lifted && !subtle ? 1.055 : 1,
      duration:.28, ease:lifted ? 'back.out(1.2)' : 'power3.out',
    })
    return () => { movement.kill() }
  }, [lifted, reduced, subtle])

  return <span className="emblem-face" data-blossom={blossom} aria-hidden="true">
    <svg ref={icon} viewBox="0 0 40 40" width="32" height="32">
      <defs>{petals.map(d => <path key={d} d={d}/>)}</defs>
      {cuts.map(([fill,,d]) => <path key={d} className="emblem-cut" fill={fill} d={d}/>)}
      <g className="filaments" opacity="0" fill="#efc78d">
        <circle cx="20" cy="20" r="1.85" />
        {petals.map((d,i) => <g key={d} transform={`rotate(${i*72} 20 20)`}>
          <path d="M20 17.4V12.3M20 16L18.2 14" stroke="#984f57" strokeWidth=".85" fill="none"/>
          <circle cx="20" cy="12.3" r=".87" fill="#984f57"/>
        </g>)}
      </g>
    </svg>
  </span>
}

export function ExperiencePicker() {
  const active = useExperience()
  const { reduced } = usePreferences()
  const next = active === 'sakura' ? 'bauhaus' : 'sakura'
  const label = next === 'sakura' ? 'Switch to Sakura Horizon' : 'Switch to Bauhaus Studio'
  const [preview, setPreview] = useState<typeof active | null>(null)
  const showing = preview === next
  useEffect(() => {
    if (!showing) return
    const dismiss = (event:KeyboardEvent) => {
      if (event.key === 'Escape') setPreview(null)
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [showing])

  return <div className="experiences" onPointerLeave={() => setPreview(null)}>
    <button type="button" className="swatch" aria-label={label}
      onPointerEnter={event => { if (event.pointerType !== 'touch') setPreview(next) }}
      onPointerCancel={() => setPreview(null)}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setPreview(next) }}
      onBlur={() => setPreview(null)}
      onClick={() => {
        // A tap has no hover phase. Keep an existing preview in place until
        // the incoming page takes over, without starting a tooltip on touch.
        if (!showing) setPreview(null)
        void switchExperience(next, reduced)
      }}>
      <Emblem blossom={(preview ?? active) === 'sakura'} lifted={showing} />
    </button>
    {showing && <span role="tooltip" className="emblem-tip">{label}</span>}
  </div>
}
