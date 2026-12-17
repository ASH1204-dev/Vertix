import { gsap } from './flip'
import { paperEdge, waveStrength } from './geometry'

export function createWave(edge: SVGPathElement, strength: number, sakura = false) {
  const scalar = { value: 0 }
  let previous = 0
  let visible = false
  let filtered = 0
  let timer: number | undefined
  let recovery: gsap.core.Tween | undefined

  function paint() {
    if (Math.abs(previous - scalar.value) < .002 && scalar.value !== 0) return
    previous = scalar.value
    edge.setAttribute('d', paperEdge(previous, sakura))
  }
  const drive = gsap.quickTo(scalar, 'value', { duration: .16, ease:'power2.out', onUpdate:paint })

  function reset() {
    clearTimeout(timer)
    drive.tween.pause()
    recovery?.kill()
    filtered = 0
    scalar.value = 0
    paint()
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (!visible) reset()
  }, { rootMargin:'120px' })
  observer.observe(edge.ownerSVGElement!)

  return {
    sample(delta: number, dt: number) {
      if (!visible || !delta || document.hidden) return
      const ms = Math.max(4, Math.min(dt, 50))
      filtered += (1000 * delta / ms - filtered) * (1 - Math.exp(-ms / 50))
      recovery?.kill()
      drive(waveStrength(filtered) * strength, scalar.value)
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        filtered = 0
        drive.tween.pause()
        recovery = gsap.to(scalar, { value:0, duration:.52, ease:'power3.out', onUpdate:paint })
      }, 75)
    },
    reset,
    destroy() {
      clearTimeout(timer)
      recovery?.kill()
      drive.tween.kill()
      observer.disconnect()
      edge.setAttribute('d', paperEdge(0, document.documentElement.dataset.experience === 'sakura'))
    },
  }
}
