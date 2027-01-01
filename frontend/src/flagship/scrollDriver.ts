import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

// Sticky positioning keeps native scroll geometry intact even before the JS chunk arrives.
// ScrollTrigger owns normalized progress. No time-based tween queues behind the wheel.
export function attachScroll(rail: HTMLElement, seek: (value: number) => void, smooth: boolean) {
  const stage = rail.firstElementChild as HTMLElement
  let extent = 1,
    closed = false,
    ticking = false,
    previous = -1
  const readLength = () => {
    extent = Math.max(1, Math.min(ScrollTrigger.maxScroll(window), rail.offsetHeight - stage.offsetHeight))
    document.documentElement.style.setProperty('--journey-offset', extent + 'px')
    return extent
  }
  function update(self: ScrollTrigger) {
    // Mobile viewports and CSS pixels can end a fraction short of the pin.
    const progress = extent > 1 && self.progress * extent >= extent - 1 ? 1 : self.progress
    if (document.hidden || closed || previous === progress) return
    previous = progress
    seek(previous)
  }
  const trigger = ScrollTrigger.create({
    trigger: rail,
    start: 0,
    end: readLength,
    invalidateOnRefresh: true,
    onUpdate: update,
    onRefresh: update,
  })
  update(trigger)
  // Lenis only handles wheel input within the runway. Touch, keys, nested
  // surfaces and the entire working area after the pin use native scrolling.
  const lenis: Lenis | null = smooth
    ? new Lenis({
        // Time-normalized wheel damping. No second scrub tween after Lenis.
        lerp: 0.21,
        autoRaf: false,
        autoResize: false,
        syncTouch: false,
        prevent: (node) =>
          node.matches('input,textarea,select,dialog,[contenteditable],[data-lenis-prevent]'),
        virtualScroll: (input) => {
          const { event, deltaY } = input
          if (
            event.type !== 'wheel' ||
            event.ctrlKey ||
            document.hidden ||
            !deltaY ||
            window.scrollY > extent ||
            (window.scrollY >= extent && deltaY > 0)
          )
            return false
          // Finish an oversized wheel step on the product controls. Further
          // input after the boundary is native, including touch and keyboard.
          if (deltaY > 0 && lenis && lenis.targetScroll < extent) {
            input.deltaY = Math.min(deltaY, extent - lenis.targetScroll)
          }
          if (!ticking) {
            ticking = true
            lenis?.raf(performance.now())
            // Wake before registering. A sleeping ticker can fire synchronously,
            // before Lenis has accepted this wheel delta.
            gsap.ticker.wake()
            gsap.ticker.add(tick, false, true)
          }
          return true
        },
      })
    : null
  function park() {
    if (ticking) gsap.ticker.remove(tick)
    ticking = false
  }
  function tick() {
    lenis?.raf(performance.now())
    if (lenis?.isScrolling !== 'smooth') park()
  }
  lenis?.on('scroll', () => ScrollTrigger.update())
  // Native input must interrupt a wheel tween even on its last few pixels.
  function interrupt() {
    if (!ticking) return
    park()
    lenis?.reset()
  }
  function keydown(event: KeyboardEvent) {
    if (['Home', 'End', 'PageDown', 'PageUp', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) interrupt()
  }
  function sync() {
    interrupt()
    lenis?.reset()
    ScrollTrigger.update()
    update(trigger)
  }
  function visibility() {
    if (document.hidden) interrupt()
    else sync()
  }
  const observer = new ResizeObserver(() => {
    const old = extent
    const ratio = trigger.progress
    const tail = Math.max(0, window.scrollY - old)
    lenis?.resize()
    if (rail.offsetHeight - stage.offsetHeight !== old) {
      trigger.refresh()
      interrupt()
      window.scrollTo({ top: Math.round(extent * ratio + tail), behavior: 'instant' })
      lenis?.reset()
      ScrollTrigger.update()
    }
  })
  window.addEventListener('keydown', keydown)
  window.addEventListener('pointerdown', interrupt, { passive: true })
  observer.observe(rail)
  observer.observe(stage)
  document.addEventListener('visibilitychange', visibility)
  return {
    reset() {
      park()
      lenis?.scrollTo(0, { immediate: true, force: true })
      ScrollTrigger.update()
    },
    destroy() {
      closed = true
      park()
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('pointerdown', interrupt)
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      trigger.kill()
      lenis?.destroy()
      document.documentElement.style.removeProperty('--journey-offset')
    },
  }
}
