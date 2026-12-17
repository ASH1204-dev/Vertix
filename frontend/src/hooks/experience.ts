import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { gsap } from '../features/flip'

type Experience = 'bauhaus' | 'sakura'
const html = document.documentElement
const listeners = new Set<() => void>()
const current = (): Experience => html.dataset.experience === 'sakura' ? 'sakura' : 'bauhaus'
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useExperience = () => useSyncExternalStore(subscribe, current)
export const loadLandscape = () => import('../features/sakura/Landscape')
let preparation: Promise<unknown> | undefined
export function prepareLandscape() {
  if (!document.querySelector('.site-hero')) return
  preparation ??= Promise.all([
    loadLandscape(),
    ...['fuji', 'flowers'].map(asset => {
      const picture = new Image()
      picture.src = '/art/sakura/' + asset + '.webp'
      return picture.decode().catch(() => undefined)
    }),
  ]).catch(() => { preparation = undefined })
  return preparation
}

let serial = 0
let stop: (() => void) | undefined

// Mask only the compositor snapshot. The actual route, focus, inputs and
// document canvases remain in place throughout both directions of the wash.
export async function switchExperience(next: Experience, reduced: boolean) {
  const id = ++serial
  stop?.()
  if (next === current()) return
  if (next === 'sakura') await prepareLandscape()
  if (serial !== id) return
  const apply = () => {
    if (serial !== id) return
    html.dataset.experience = next
    const tint = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (tint) tint.content = next === 'sakura' ? '#232a32' : '#f7f1e2'
    try { localStorage.setItem('vertix-experience', next) } catch { /* Session only. */ }
    flushSync(() => listeners.forEach(fn => fn()))
  }
  if (reduced || !document.startViewTransition || document.hidden) return apply()

  const reverse = next === 'bauhaus'
  const front = { t:0 }
  const paint = () => {
    const w = innerWidth, h = innerHeight
    const y = (f: number) => h * (reverse ? 1 - f : f)
    const k = 1.55 * front.t - .26
    const path = [
      'M-1', y(-.01), 'V', y(k - .15),
      'C', w * .22, y(k + .1), w * .37, y(k - .14), w * .56, y(k + .03),
      'S', w * .82, y(k + .24), w + 1, y(k + .17),
      'V', y(-.01), 'Z',
    ]
    html.style.setProperty('--wash', 'path("' + path.join(' ') + '")')
  }
  paint()
  html.classList.add('washing')
  const transition = document.startViewTransition(apply)
  let tween: gsap.core.Tween | undefined
  const clear = () => {
    if (stop !== cancel) return
    stop = undefined
    html.classList.remove('washing')
    html.style.removeProperty('--wash')
    document.removeEventListener('visibilitychange', cancel)
    window.removeEventListener('resize', cancel)
    tween?.kill()
  }
  const cancel = () => { transition.skipTransition(); clear() }
  stop = cancel
  document.addEventListener('visibilitychange', cancel)
  window.addEventListener('resize', cancel)
  void transition.finished.then(clear, clear)
  void transition.ready.then(() => {
    if (id !== serial || stop !== cancel) return
    tween = gsap.to(front, { t:1, duration:.76, ease:'power2.inOut', onUpdate:paint, onComplete:cancel })
  }, clear)
}
