import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { createSurvey } from './survey'
import { Playback } from './Signature'
import { ease, resolution, useFilm } from './motion'
import './crossing.css'

const portrait = '(orientation: portrait) and (max-width: 1024px)'

export default function Crossing() {
  const state = useFilm('ascent')
  const { playing, active, bind, reduced, finish } = state
  const root = useRef<HTMLElement>(null)
  const survey = useRef<HTMLCanvasElement>(null)
  const screen = useRef<HTMLCanvasElement>(null)
  const point = useRef({ x: 0, y: 0, side: 0 })
  const refresh = useRef(() => {})

  useLayoutEffect(() => {
    const sheet = survey.current!,
      c = sheet.getContext('2d')
    if (!c) return
    let paint: ReturnType<typeof createSurvey>,
      frame = 0,
      last = 0,
      x = 0,
      y = 0,
      f = 0
    function draw(time: number) {
      frame = 0
      const target = point.current
      const s = reduced ? 1 : 1 - Math.exp(-Math.min(64, last ? time - last : 16) / 105)
      last = time
      x += (target.x - x) * s
      y += (target.y - y) * s
      f += (target.side - f) * s
      const moving =
        Math.max(Math.abs(x - target.x), Math.abs(y - target.y), Math.abs(f - target.side)) > 0.001
      if (!moving) {
        x = target.x
        y = target.y
        f = target.side
      }
      paint(c!, reduced ? f * 0.33 : f, x, y)
      if (moving) schedule()
    }
    function schedule() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw)
    }
    function resize() {
      const stacked = matchMedia(portrait).matches
      if (stacked) {
        point.current = { x: 0, y: 0, side: 0 }
        x = y = f = 0
      }
      resolution(sheet, stacked ? 1792000 : undefined)
      paint = createSurvey(sheet.width, sheet.height, stacked)
      paint(c!, f, x, y)
    }
    resize()
    refresh.current = schedule
    let delay = 0
    function resized() {
      clearTimeout(delay)
      delay = window.setTimeout(resize, 120)
    }
    window.addEventListener('resize', resized)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.removeEventListener('resize', resized)
      clearTimeout(delay)
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [reduced])

  useLayoutEffect(() => {
    if (!active) return
    const city = screen.current!,
      element = root.current!,
      mark = document.getElementById('signature')!
    const c = city.getContext('2d')
    if (!c) {
      finish()
      return
    }
    let progress = 0
    let draw: ((f: number) => void) | undefined
    let alive = true,
      stop = () => {},
      sx = 0,
      sy = 0,
      scale = 1,
      settled = false
    function resize() {
      resolution(city, matchMedia(portrait).matches ? 1700000 : 2560000)
      settled = false
      scale = Math.min(innerWidth * (innerWidth < innerHeight ? 0.7 : 0.5), innerHeight * 0.79) / mark.offsetWidth
      sx = (innerWidth - mark.offsetWidth * scale) * 0.5 - mark.offsetLeft
      sy = innerHeight * 0.486 - parseFloat(getComputedStyle(mark).top)
      draw?.(progress)
    }
    mark.style.visibility = 'hidden'
    window.addEventListener('resize', resize)
    Promise.all([import('./nocturne'), document.fonts.load('400 36px VSer').catch(() => {})])
      .then(([module]) => {
        if (!alive) return
        const paint = module.nocturne()
        resize()
        draw = (fraction: number) => {
          progress = fraction
          const t = 1.38 + fraction * 8.27
          // Once the camera arrives the remainder is a compositor-only pullback.
          if (!settled || t < 8.24) paint(c, t)
          settled = t >= 8.24
          const dock = ease(t, 7.29, 9.33),
            rise = ease(t, 5.77, 6.86),
            lift = ease(t, 7.6, 9.55)
          mark.style.visibility = 'visible'
          mark.style.clipPath = 'inset(0 0 ' + (100 - rise * 100) + '% 0)'
          mark.style.transform =
            'translate(' +
            sx * (1 - dock) +
            'px,calc(-50% + ' +
            (sy + 52 * (1 - rise)) * (1 - dock) +
            'px)) scale(' +
            (1 + (scale - 1) * (1 - dock)) +
            ')'
          city.style.transform = 'translateY(' + -95 * lift * lift + '%) scale(' + (1 - 0.38 * lift) + ')'
          element.style.setProperty('--dawn', String(ease(t, 7.45, 9.4)))
          // The letters cross two opposite luminances at once. Invert the
          // light against each pixel until the city has cleared the dock.
          mark.style.color = t < 9.31 ? '#fff8e6' : '#192820'
          mark.style.mixBlendMode = t > 8.35 && t < 9.31 ? 'difference' : ''
          element.style.setProperty('--arrival', String(ease(t, 8.97, 9.58)))
        }
        stop = bind(draw)
      })
      .catch(finish)
    return () => {
      alive = false
      stop()
      window.removeEventListener('resize', resize)
      for (const k of ['visibility', 'clip-path', 'transform', 'color', 'mix-blend-mode'])
        mark.style.removeProperty(k)
      element.style.removeProperty('--dawn')
      element.style.removeProperty('--arrival')
    }
  }, [active, finish, bind])

  function aim(side: number, x: number, y: number) {
    if (matchMedia(portrait).matches || matchMedia('(hover: none)').matches) return
    point.current = { side, x, y }
    refresh.current()
  }
  return (
    <div ref={state.rail} data-runway={active ? 'ascent' : undefined}>
      <main className={'crossing' + (playing ? ' ascending' : '')} ref={root}>
        <canvas ref={survey} aria-hidden className="terrain" />
        {active && <canvas ref={screen} aria-hidden className="city" />}
        <div className="gate-links" inert={playing} onPointerLeave={() => aim(0, 0, 0)}>
          {(['Document', 'Presentation'] as const).map((label, i) => {
            const side = i ? 1 : -1
            return (
              <Link
                key={label}
                className="destination"
                to={i ? '/presentations' : '/workspace/new'}
                state={{ cinematic: i ? 'breakaway' : 'focus' }}
                viewTransition={!reduced && !matchMedia('(hover: none)').matches}
                onPointerMove={(e) =>
                  aim(side, (2 * e.clientX) / innerWidth - 1, (2 * e.clientY) / innerHeight - 1)
                }
                onPointerDown={(e) =>
                  e.pointerType !== 'touch' && aim(side, (2 * e.clientX) / innerWidth - 1, (2 * e.clientY) / innerHeight - 1)
                }
                onFocus={() => aim(side, side * 0.43, 0)}
                onBlur={() => aim(0, 0, 0)}
              >
                <span>
                  {label} <i>{i ? 'Studio' : 'Extraction'}</i>
                </span>
                <small>
                  {i ? 'Give your thinking a visual voice.' : 'Make sense of any document.'}{' '}
                  <ArrowUpRight size={18} />
                </small>
              </Link>
            )
          })}
        </div>
        <nav aria-label="Gateway" inert={playing}>
          <Link className="gate-atlas" to="/atlas">
            Examples
          </Link>
          <Link to="/workspace">
            Workspace <ArrowUpRight size={16} />
          </Link>
        </nav>
        <Playback state={state} name="Nocturne Ascent" />
      </main>
    </div>
  )
}
