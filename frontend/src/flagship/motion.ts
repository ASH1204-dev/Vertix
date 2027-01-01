import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { usePreferences } from '../hooks/Preferences'
import type { attachScroll } from './scrollDriver'

export const ease = (t: number, a = 0, b = 1) => {
  const f = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return f * f * (3 - 2 * f)
}

export function resolution(canvas: HTMLCanvasElement, pixels = 3317760) {
  const w = canvas.clientWidth || 1,
    h = canvas.clientHeight || 1
  const scale = Math.min(devicePixelRatio, 2, Math.sqrt(pixels / (w * h)))
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
}

type Film = 'ascent' | 'focus' | 'breakaway'
type Paint = (progress: number) => void
// Map distance to artwork time without a second clock. Each curve is
// strictly increasing, so reversing input retraces the same frame.
export function filmProgress(film: Film, p: number) {
  if (p <= 0 || p >= 1) return Math.min(1, Math.max(0, p))
  switch (film) {
    // Reserve space for the title, docking and the last lift off the map.
    case 'ascent':
      return p + 0.235 * p * (1 - p)
    // Ease through the transfer of the total from one sheet to the next.
    case 'focus':
      return p + 0.023 * Math.sin(2 * Math.PI * p)
    // Extend the transition from the finish line through the chart to the form.
    case 'breakaway':
      return p + 0.28 * p * p * (1 - p)
  }
}
// Only remember completed history entries for this page lifetime.
let arrivedAtGateway = false
const completedEntries = new Set<string>()
function paintCue(node: HTMLElement, fraction: number) {
  // Keep progress local to the cue. Inheriting a property through the whole
  // product would invalidate every field and every SVG node on each scroll.
  const meter = node.querySelector<HTMLElement>('.scroll-instruction i')
  if (meter) meter.style.transform = 'scaleX(' + fraction + ')'
}

export function useFilm(film: Film, enabled = true) {
  const { reduced, preferences } = usePreferences()
  const location = useLocation()
  const navigation = useNavigationType()
  const key = location.key + '/' + film
  const [requested, play] = useState<boolean>(() =>
    Boolean(
      enabled && !reduced && !completedEntries.has(key) &&
      (film === 'ascent' ? (!arrivedAtGateway && !location.state?.gateway) || location.state?.cinematic === film : navigation !== 'POP' && location.state?.cinematic === film),
    ),
  )
  const [painted, setPainted] = useState(false)
  const [arrived, setArrived] = useState(false)
  const rail = useRef<HTMLDivElement>(null)
  const driver = useRef<ReturnType<typeof attachScroll> | null>(null)
  const paint = useRef<Paint | null>(null)
  const value = useRef(0)
  const active = requested && enabled && !reduced
  const playing = active && !(arrived && painted)

  // Canvas artwork can finish loading after a visitor has already scrolled.
  const bind = useCallback(
    (render: Paint) => {
      paint.current = render
      render(filmProgress(film, value.current))
      setPainted(true)
      return () => {
        if (paint.current === render) paint.current = null
      }
    },
    [film],
  )
  const finish = useCallback(() => {
    if (film === 'ascent') arrivedAtGateway = true
    completedEntries.add(key)
    play(false)
    setPainted(false)
    setArrived(false)
    value.current = 0
  }, [film,key])
  const replay = () => {
    driver.current?.reset()
    window.scrollTo({ top: 0, behavior: 'instant' })
    value.current = 0
    paint.current?.(0)
    setArrived(false)
    play(true)
  }
  useLayoutEffect(() => {
    if (!active || !rail.current) {
      if (requested) finish()
      return
    }
    const node = rail.current
    const html = document.documentElement
    const prior = history.scrollRestoration
    history.scrollRestoration = 'manual'
    html.dataset.reel = film
    let closed = false
    window.scrollTo({ top: 0, behavior: 'instant' })
    const seek = (fraction: number) => {
      const wasEnd = value.current === 1
      value.current = fraction
      if (wasEnd !== (fraction === 1)) {
        if (fraction === 1) {
          if(film === 'ascent') arrivedAtGateway = true
          completedEntries.add(key)
        }
        setArrived(fraction === 1)
      }
      paint.current?.(filmProgress(film, fraction))
      paintCue(node, fraction)
    }
    // Don't expose the destination or advance an unpainted film on a slow connection.
    // Load the driver in parallel with the artwork and pin to the first rendered frame.
    import('./scrollDriver')
      .then(({ attachScroll }) => {
        if (!closed) driver.current = attachScroll(node, seek, preferences.motion === 'system')
      })
      .catch(() => {
        if (!closed) finish()
      })
    function onEscape(e: KeyboardEvent) {
      if (e.key === 'Escape' && value.current < 1) finish()
    }
    // Once someone starts working, retire the pin and all cinematic resources.
    // Keep the relative position of the real page when removing the scroll distance.
    function engage(e: Event) {
      if (value.current !== 1 || film === 'ascent' || !(e.target instanceof Element)) return
      if (e.target.closest('.film-replay, .film-skip')) return
      if (e.target.closest('input,textarea,select,summary,[contenteditable],.intake-actions,.ps-form button'))
        finish()
    }
    document.addEventListener('keydown', onEscape)
    node.addEventListener('focusin', engage)
    return () => {
      closed = true
      const offset = parseFloat(html.style.getPropertyValue('--journey-offset')) || 0
      const y = Math.max(0, window.scrollY - offset)
      driver.current?.destroy()
      driver.current = null
      node.removeEventListener('focusin', engage)
      document.removeEventListener('keydown', onEscape)
      delete html.dataset.reel
      history.scrollRestoration = prior
      if (node.isConnected) window.scrollTo({ top: y, behavior: 'instant' })
      value.current = 0
    }
  }, [active, film, requested, finish, key, preferences.motion])
  useLayoutEffect(() => {
    if (!playing) return
    document.documentElement.dataset.film = film
    if (rail.current) paintCue(rail.current, value.current)
    return () => {
      delete document.documentElement.dataset.film
    }
  }, [film, playing, painted])
  return { active, playing, painted, finish, bind, rail, replay, reduced, film }
}
export type FilmState = ReturnType<typeof useFilm>
