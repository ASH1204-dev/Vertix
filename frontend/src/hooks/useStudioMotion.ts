import { useLayoutEffect, useRef } from 'react'
import type { MouseEvent, RefObject } from 'react'
import { createTimeline, stagger } from 'animejs'
import Lenis from 'lenis'
import { gsap } from '../features/flip'
import { counterweight } from '../features/geometry'
import { createWave } from '../features/wave'
import { usePreferences } from './Preferences'
import { useExperience } from './experience'

let assembled = false

export function useStudioMotion(root: RefObject<HTMLElement | null>, compact: boolean) {
  const { reduced, preferences } = usePreferences()
  const subtle = preferences.motion === 'subtle'
  const sakura = useExperience() === 'sakura'
  const lenis = useRef<Lenis | null>(null)

  // The scroll controller belongs to the route and outlives both art directions.
  useLayoutEffect(() => {
    if (reduced || subtle) return
    const smooth = new Lenis({
      autoRaf:false, smoothWheel:true, lerp:.115, syncTouch:false,
      prevent: node => node.matches('textarea, dialog, pre, [data-lenis-prevent]'),
    })
    lenis.current = smooth
    return () => {
      smooth.destroy()
      lenis.current = null
    }
  }, [reduced, subtle])

  useLayoutEffect(() => {
    const host = root.current
    if (!host || reduced) { assembled = true; return }
    const field = host.querySelector<SVGSVGElement>('.framework')!
    const hero = host.querySelector<HTMLElement>('.site-hero')!
    const disc = field.querySelector('.counterweight')!
    const wedge = field.querySelector('.wedge')!
    const pendulum = field.querySelector('.pendulum')!
    const arc = field.querySelector('.arc')!
    const divider = host.querySelector<SVGSVGElement>('.paper-edge')!
    const wave = createWave(divider.querySelector('path')!, subtle ? .5 : 1, sakura)
    const baseline = field.querySelectorAll('.datum')
    const rails = field.querySelectorAll('.rail')
    const scroll = { progress:0, angle:0, rail:0, pivot:0, arcCut:0, baselineCut:0 }
    const pointer = { angle:0, rail:0, pivot:0 }
    const entry = { angle:0, rail:0, pivot:0, scale:1, stroke:0 }
    const fine = matchMedia('(hover: hover) and (pointer: fine)')
    const strength = (subtle ? .5 : 1) * (compact ? .5 : innerWidth < 1280 ? .8 : 1)
    function drawLines() {
      if (sakura) return
      rails.forEach(line => line.setAttribute('stroke-dashoffset', String(entry.stroke)))
      arc.setAttribute('stroke-dashoffset', String(entry.stroke - scroll.arcCut))
      baseline.forEach(line => line.setAttribute('stroke-dashoffset', String(entry.stroke + scroll.baselineCut)))
    }
    function draw() {
      if (sakura) return
      const p = gsap.utils.clamp(0, 1, (scroll.progress - .2) / .45)
      const weight = strength * (1 - p * p * (3 - 2 * p))
      const angle = entry.angle + scroll.angle + weight * pointer.angle
      const rail = (compact ? .32 : 1) * (entry.rail + scroll.rail + weight * pointer.rail)
      const pivot = -16 + entry.pivot + scroll.pivot + weight * pointer.pivot
      const [x, y] = counterweight(angle, compact)
      disc.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + entry.scale + ')')
      wedge.setAttribute('transform', 'translate(0 ' + rail + ') rotate(' + weight * pointer.rail * .054 + (compact ? ' 24 88)' : ' 100 342)'))
      pendulum.setAttribute('transform', 'rotate(' + pivot + (compact ? ' 86 22)' : ' 174 68)'))
    }

    // Assembly owns only the entrance offsets. The scroll and pointer inputs stay independent.
    const intro = createTimeline({
      autoplay:false,
      onUpdate:() => { draw(); drawLines() },
      onComplete:() => { host.classList.remove('assembling') },
    })
    const entering = !assembled && !location.hash && window.scrollY < 2
    assembled = true
    if (entering && sakura) {
      intro.add(host.querySelectorAll('.line-mask > span'), {
        y:['.45em','0em'], clipPath:['inset(0 0 100% 0)','inset(0 0 -20% 0)'],
        duration:subtle ? 210 : 590, delay:stagger(112), ease:'outQuart',
      }, 0).play()
    } else if (entering) {
      host.classList.add('assembling')
      Object.assign(entry, { angle:-3 * strength, scale:.975, rail:-19 * strength, pivot:-6 * strength, stroke:1 })
      draw()
      drawLines()
      const find = (name: string) => host.querySelectorAll(name)
      intro.add(find('.grain'), { opacity:[0,.028], duration:220 }, 0)
        .add(entry, { stroke:[1,0], duration:430, ease:'inOutCubic' }, 110)
      if (!compact) intro.add(find('.register'), { opacity:[0,1], duration:150 }, 375)
      intro.add(find('.line-mask > span'), { y:['1.14em','0em'], opacity:[0,1], duration:505, delay:stagger(88), ease:'outQuint' }, 250)
        .add(entry, { angle:[-3 * strength,0], scale:[.975,1], duration:535, ease:'outCubic' }, 400)
        .add(entry, { rail:[-19 * strength,0], duration:405, ease:'outQuart' }, 455)
        .add(entry, { pivot:[-6 * strength,0], duration:430, ease:'outCubic' }, 505)
        .add(find('.hero-copy'), { y:[10,0], opacity:[0,1], duration:350, ease:'outQuart' }, 650)
        .add(find('.site-hero .intake-actions'), { y:[-7,0], opacity:[0,1], duration:360, ease:'outCubic' }, 730)
        .add(find('.tab-entry'), { y:[12,0], opacity:[0,1], duration:320, delay:stagger(30), ease:'outQuart' }, 850)
      if (subtle) intro.speed = 3
      intro.play()
    }
    const heading = host.querySelector<HTMLElement>('#example-title')!
    const reveal = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        heading.classList.add('heading-in')
        reveal.disconnect()
      }
    })
    if (!heading.classList.contains('heading-in')) reveal.observe(heading)
    const finish = () => {
      if (entering && !intro.completed) { intro.complete(); draw(); drawLines() }
    }
    const events = new AbortController()
    const options = { signal:events.signal, passive:true }
    for (const name of ['pointerdown', 'focusin', 'wheel', 'keydown', 'touchstart']) {
      window.addEventListener(name, finish, options)
    }

    const toAngle = gsap.quickTo(pointer, 'angle', { duration:.42, ease:'power3.out', onUpdate:draw })
    const toRail = gsap.quickTo(pointer, 'rail', { duration:.34, ease:'power2.out', onUpdate:draw })
    const toPivot = gsap.quickTo(pointer, 'pivot', { duration:.48, ease:'power3.out', onUpdate:draw })
    let rect: DOMRect | undefined
    let mouse: PointerEvent | undefined
    const resetPointer = () => {
      mouse = undefined
      for (const drive of [toAngle, toRail, toPivot]) drive.tween.duration(.6)
      toAngle(0)
      toRail(0)
      toPivot(0)
    }
    hero.addEventListener('pointermove', e => {
      if (!sakura && fine.matches && e.pointerType !== 'touch' && !e.buttons && !document.querySelector('dialog:modal')) mouse = e
    }, options)
    hero.addEventListener('pointerleave', resetPointer, options)
    hero.addEventListener('pointercancel', resetPointer, options)
    window.addEventListener('blur', resetPointer, options)
    function move(e: PointerEvent) {
      rect ??= field.getBoundingClientRect()
      const clamp = gsap.utils.clamp(-1, 1)
      const u = clamp(2 * (e.clientX - rect.left) / rect.width - 1)
      const v = clamp(2 * (e.clientY - rect.top) / rect.height - 1)
      const t = clamp(.669 * u + .743 * v)
      toAngle.tween.duration(.42)
      toRail.tween.duration(.34)
      toPivot.tween.duration(.48)
      toAngle(2.4 * t)
      toRail(10 * v - 2 * t)
      toPivot(gsap.utils.clamp(-3.5, 3.5, -2.8 * u + .9 * v))
    }

    const smooth = lenis.current
    let lastY = window.scrollY
    let distance = 0
    let cleanupScroll: (() => void) | undefined
    // On sustained slow frames, drop secondary effects before the next interaction.
    // Measure wall time because GSAP smooths long gaps on its virtual clock.
    let lastFrame = performance.now()
    let slow = 0
    const tick = (seconds: number, delta: number) => {
      if (document.hidden) return
      if (slow < 4) {
        const now = performance.now()
        slow = now-lastFrame > 95 ? slow+1 : Math.max(0,slow-1)
        lastFrame = now
        if (slow === 4) host.dataset.constrained = ''
      }
      smooth?.raf(seconds * 1000)
      if (mouse) { move(mouse); mouse = undefined }
      if (distance) { wave.sample(distance, delta); distance = 0 }
    }
    const nativeScroll = () => {
      rect = undefined
      if (!smooth) distance += window.scrollY - lastY
      lastY = window.scrollY
      finish()
    }
    const unsubscribe = smooth?.on('scroll', instance => { distance += instance.velocity })
    window.addEventListener('scroll', nativeScroll, options)
    document.addEventListener('visibilitychange', () => {
      distance = 0
      wave.reset()
      if (document.hidden) finish()
    }, options)
    const modal = new MutationObserver(() => {
      if (document.querySelector('dialog:modal')) smooth?.stop()
      else smooth?.start()
    })
    modal.observe(host, { subtree:true, attributes:true, attributeFilter:['open'], childList:true })
    gsap.ticker.add(tick)

    // Keep the initial content independent of the scroll plugin's loading time.
    void import('gsap/ScrollTrigger').then(({ ScrollTrigger }) => {
      if (events.signal.aborted) return
      gsap.registerPlugin(ScrollTrigger)
      const update = smooth?.on('scroll', () => ScrollTrigger.update())
      const context = gsap.context(() => {
        const scene = gsap.timeline({
          defaults: { ease:'none' }, onUpdate:() => { draw(); drawLines() },
          scrollTrigger: {
            trigger:host, start:'top top', end:() => '+=' + Math.max(1, Math.min(
              divider.getBoundingClientRect().top + window.scrollY, ScrollTrigger.maxScroll(window))),
            invalidateOnRefresh:true, scrub:.22,
          },
        })
        if (sakura) {
          scene.to(hero.querySelector('.horizon'), { '--sky-lift':(subtle ? 8 : 28) + 'px', duration:1 }, 0)
            .fromTo(hero.parentElement, { '--rule-scale':.65 }, { '--rule-scale':1, duration:.4 }, .6)
          return
        }
        scene.to(scroll, { progress:1, duration:1 }, 0)
          .to(scroll, { angle:5 * strength, duration:.62 }, .06)
          .to(scroll, { rail:20 * strength, duration:.62 }, .1)
          .to(scroll, { pivot:8 * strength, duration:.53 }, .1)
          .to(scroll, { arcCut:.15 * strength, duration:.62 }, .06)
          .fromTo(hero.parentElement, { '--rule-scale':.65 }, { '--rule-scale':1, duration:.4 }, .6)
        if (!compact) scene.to(scroll, { baselineCut:.156 * strength, duration:.5 }, .34)
          .to('.end-tick', { y:14 * strength, duration:.5 }, .34)
      }, host)
      let refresh = 0
      const resize = () => {
        cancelAnimationFrame(refresh)
        refresh = requestAnimationFrame(() => {
          rect = undefined
          smooth?.resize()
          ScrollTrigger.refresh()
        })
      }
      const observer = new ResizeObserver(resize)
      observer.observe(host)
      observer.observe(hero)
      void document.fonts.ready.then(() => { if (!events.signal.aborted) resize() })
      cleanupScroll = () => {
        cancelAnimationFrame(refresh)
        observer.disconnect()
        update?.()
        context.revert()
      }
    }).catch(() => { /* Native scrolling and the static drawing remain available. */ })

    return () => {
      reveal.disconnect()
      delete host.dataset.constrained
      events.abort()
      modal.disconnect()
      gsap.ticker.remove(tick)
      cleanupScroll?.()
      unsubscribe?.()
      wave.destroy()
      intro.revert()
      host.classList.remove('assembling')
      rails.forEach(line => line.removeAttribute('stroke-dashoffset'))
      arc.removeAttribute('stroke-dashoffset')
      baseline.forEach(line => line.removeAttribute('stroke-dashoffset'))
      for (const drive of [toAngle, toRail, toPivot]) drive.tween.kill()
      Object.assign(scroll, { progress:0, angle:0, rail:0, pivot:0 })
      Object.assign(pointer, { angle:0, rail:0, pivot:0 })
      Object.assign(entry, { angle:0, rail:0, pivot:0, scale:1 })
      draw()
    }
  }, [root, compact, reduced, subtle, sakura])

  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    const target = root.current?.querySelector<HTMLElement>('#example')
    if (!lenis.current || !target) return
    event.preventDefault()
    if (location.hash !== '#example') history.pushState(history.state, '', '#example')
    lenis.current.scrollTo(target, {
      duration:.55,
      onComplete:() => target.focus({ preventScroll:true }),
    })
  }
}
