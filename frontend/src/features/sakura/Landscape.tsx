import { useLayoutEffect, useRef } from 'react'
import { createTimer } from 'animejs'
import { gsap } from '../flip'
import { usePreferences } from '../../hooks/Preferences'
import { Bough } from './Bough'
import './landscape.css'

const joints = {
  branch: { swing:.48, speed:.82, response:1.4 },
  shoot: { swing:.83, speed:1.08, response:2.8 },
  twig: { swing:2.4, speed:1.65, response:6 },
  flower: { swing:3.9, speed:2.4, response:11 },
  leaf: { swing:11, speed:5.4, response:22 },
}

function readJoints(host:Element, offset = 0) {
  return Array.from(host.querySelectorAll<SVGGElement>('[data-joint]'), (node, i) => {
    const kind = node.dataset.joint as keyof typeof joints
    const x = Number(node.dataset.x), y = Number(node.dataset.y)
    return { node, x, y, sx:0, sy:0, phase:offset + i * 2.39, speedOffset:i % 5 * .08,
      bend:0, velocity:0, ...joints[kind] }
  })
}

type Weather = {
  wind: (x:number, y:number) => number
  scatter: (elapsed:number, dt:number) => void
  play: (running:boolean) => void
}

// The sprig in the paper margin can remain visible after the hero scrolls away.
// Observe each print separately and only advance time while it is in view.
function sway(host:Element, parts:ReturnType<typeof readJoints>, fps:number, strength:number, weather?:Weather) {
  let elapsed = 0
  const breeze = createTimer({
    autoplay:false, frameRate:fps,
    onUpdate(clock) {
      const dt = Math.max(0, Math.min(.04, clock.deltaTime / 1000))
      elapsed += dt * strength
      for (const part of parts) {
        const { phase, speed, node, x, y } = part
        if (weather) {
          const gust = weather.wind(part.sx, part.sy)
          part.velocity += ((gust - part.bend) * 94 - 14 * part.velocity) * dt
          part.bend += part.velocity * dt
        }
        const angle = part.swing * (.72 * Math.sin(elapsed * (speed + part.speedOffset) + phase)
          + .28 * Math.sin(elapsed * speed * 2.37 + phase * 2))
        const rotation = (strength * (angle + part.response * part.bend)).toFixed(3)
        node.setAttribute('transform', `rotate(${rotation} ${x} ${y})`)
      }
      weather?.scatter(elapsed, dt * strength)
    },
  })
  const gateway = host.closest('.vx')
  let visible = false
  function update() {
    const running = visible && !document.hidden && (!gateway || gateway.hasAttribute('data-sky'))
    if (running) breeze.resume()
    else breeze.pause()
    weather?.play(running)
    host.setAttribute('data-playing', String(running))
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    update()
  })
  gateway?.addEventListener('skychange',update)
  observer.observe(host)
  document.addEventListener('visibilitychange', update)
  return () => {
    document.removeEventListener('visibilitychange', update)
    gateway?.removeEventListener('skychange',update)
    observer.disconnect()
    breeze.cancel()
    parts.forEach(part => part.node.removeAttribute('transform'))
    host.removeAttribute('data-playing')
  }
}

function terrain(host: HTMLDivElement, sparse: boolean, subtle: boolean, reduced: boolean) {
  const canvas = host.querySelector('canvas')!
  const ctx = canvas.getContext('2d')
  const strength = subtle ? .42 : 1
  const pinned = !!host.closest('.vx-stage')
  const parts = readJoints(pinned ? host.querySelector('.west')! : host)
  let width = 0, height = 0
  const petals = Array.from({ length:sparse ? 7 : 18 }, (_, i) => ({
    x:(i * .618 + .098) % 1, y:(i * .414 + .42) % 1,
    depth:.38 + (i * .293) % .72, phase:i * 1.7, drift:0,
  }))
  const wind = { x:-500, y:-500, force:0 }
  const localWind = (x:number, y:number) => {
    if (Math.abs(wind.force) < .001) return 0
    const dist = ((wind.x - x) ** 2 + (wind.y - y) ** 2) / 32000
    return wind.force * Math.max(0, 1 - dist) ** 2
  }
  function scatter(t:number, dt:number) {
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    for (const p of petals) {
      const r = p.depth * (sparse ? 6 : 8.5)
      const spin = p.phase + t * (.8 + p.depth)
      p.drift += localWind(p.x * width, p.y * height) * dt * 150
      p.drift *= Math.exp(-dt * 2.6)
      p.x += (9 + Math.sin(spin * .5) * 14 + p.drift) * dt / width
      p.y += (10 + 11 * p.depth + 3 * Math.sin(spin)) * dt / height
      if (p.y > 1.04) { p.y = -.04; p.x = Math.random() }
      if (p.x > 1.04) p.x = -.04
      ctx.save()
      const x = p.x * width, y = p.y * height
      ctx.translate(x, y)
      ctx.rotate(spin * .53 + .65 * Math.sin(spin))
      ctx.scale(r, r * (.15 + .85 * Math.abs(Math.cos(spin * .92))))
      // A cleft in one side and a folded, lighter leading edge.
      ctx.globalAlpha = (.3 + .48 * p.depth) * (x > width * .29 && x < width * .71 ? .32 : 1)
      ctx.fillStyle = '#d3a9aa'
      ctx.beginPath()
      ctx.moveTo(-1, .06)
      ctx.bezierCurveTo(-.67, -.6, .62, -.73, .96, -.15)
      ctx.lineTo(.74, .02)
      ctx.quadraticCurveTo(1.28, .36, .48, .45)
      ctx.quadraticCurveTo(-.46, .66, -1, .06)
      ctx.fill()
      ctx.fillStyle = '#975f67'
      ctx.beginPath()
      ctx.moveTo(-1,.06)
      ctx.quadraticCurveTo(.2,-.16,.84,.22)
      ctx.quadraticCurveTo(.07,.75,-1,.06)
      ctx.fill()
      ctx.restore()
    }
  }
  function measure() {
    width = host.clientWidth || 1
    height = host.clientHeight || 1
    const ratio = Math.min(devicePixelRatio, sparse ? 1 : 1.5)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx?.setTransform(ratio,0,0,ratio,0,0)
    const origin = host.getBoundingClientRect()
    for (const part of parts) {
      const matrix = part.node.ownerSVGElement?.getScreenCTM()
      if (!matrix) continue
      const pt = new DOMPoint(part.x, part.y).matrixTransform(matrix)
      part.sx = pt.x - origin.x
      part.sy = pt.y - origin.y
    }
    scatter(0, 0)
  }
  const resize = new ResizeObserver(measure)
  resize.observe(host)
  measure()
  if (reduced) return () => resize.disconnect()

  // Name the layers so omitting stratus on small devices cannot change mist timing.
  // Offset their turnarounds so the air never comes to a stop all at once.
  const drift = (selector:string, distance:number, opacity:number, duration:number, phase:number) =>
    gsap.to(host.querySelector(selector), {
      xPercent:distance * strength, opacity, ease:'sine.inOut', yoyo:true,
      duration, repeat:-1, paused:true,
    }).progress(phase)
  const sky = [
    drift('.cirrus', 16, .35, 47, .28),
    drift('.summit', -28, .24, 41, .26),
    drift('.foothills', 22, .52, 35, .35),
    drift('.valley', -25, .36, 32, .52),
    drift('.afterglow', 0, .13, 17, .6),
  ]
  if (!sparse) sky.push(drift('.stratus', -19, .21, 35, .36))
  const settle = gsap.quickTo(wind, 'force', { duration:.8, ease:'power2.out' })
  const stir = (event:PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.buttons) return
    const motion = event.movementX + event.movementY * .65
    if (!motion) return
    wind.x = event.clientX
    wind.y = event.clientY + (pinned ? 0 : scrollY)
    settle(0, gsap.utils.clamp(-1,1,wind.force + motion * .036))
  }
  function play(running:boolean) {
    if (running) {
      window.addEventListener('pointermove', stir, { passive:true })
    } else {
      window.removeEventListener('pointermove', stir)
      settle.tween.pause()
      wind.force = 0
    }
    sky.forEach(layer => layer.paused(!running))
  }
  const stop = sway(host, parts, sparse || pinned ? 30 : 60, strength, {
    wind:localWind, scatter, play,
  })
  return () => {
    stop()
    window.removeEventListener('pointermove', stir)
    resize.disconnect()
    settle.tween.kill()
    sky.forEach(layer => layer.revert())
  }
}

export default function Landscape({ compact }: { compact:boolean }) {
  const scene = useRef<HTMLDivElement>(null)
  const { preferences, reduced } = usePreferences()
  const sparse = compact || navigator.hardwareConcurrency <= 4
  useLayoutEffect(() => terrain(scene.current!, sparse, preferences.motion === 'subtle', reduced),
    [sparse, preferences.motion, reduced])
  return <div className="living-print" ref={scene}>
    <svg width="0" height="0" aria-hidden="true">
      <defs>
        <linearGradient id="sky-depth">
          <stop stopColor="white" />
          <stop offset=".5" stopColor="white" stopOpacity=".18" />
          <stop offset=".85" stopColor="white" />
        </linearGradient>
        <mask id="high-sky" maskContentUnits="objectBoundingBox">
          <path fill="url(#sky-depth)" d="M0 0H1V.61Q.9 .56 .835 .47Q.73 .63 .57 .64L0 .6Z" />
        </mask>
      </defs>
    </svg>
    <div className="afterglow" />
    <div className="high-clouds">
      <div className="drift cirrus" />
      {!sparse && <div className="drift stratus" />}
    </div>
    {!reduced && <div className="drift summit" />}
    <div className="drift foothills" />
    <div className="drift valley" />
    <Bough sparse={sparse}/>
    <Bough right sparse={sparse}/>
    <canvas />
  </div>
}

export function MarginBranch() {
  const branch = useRef<HTMLDivElement>(null)
  const { preferences, reduced } = usePreferences()
  useLayoutEffect(() => {
    if (reduced) return
    const sprig = branch.current!.querySelector('svg')!
    return sway(sprig, readJoints(sprig, 1.7), 30, preferences.motion === 'subtle' ? .29 : .7)
  }, [preferences.motion, reduced])
  return <div ref={branch} className="margin-branch" aria-hidden="true"><Bough sparse right /></div>
}
