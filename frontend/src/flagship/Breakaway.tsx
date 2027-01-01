import { useLayoutEffect, useRef } from 'react'
import { ease, resolution, type FilmState } from './motion'
import type { Targets } from './race'

function measure(root: HTMLElement): Targets {
  const top = root.getBoundingClientRect().top
  const unit = Math.min(innerWidth / 1600, innerHeight / 900)
  function map(selector: string) {
    const r = root.querySelector(selector)!.getBoundingClientRect()
    return {
      x: 800 + (r.left - innerWidth / 2) / unit,
      y: 450 + (r.top - top - innerHeight / 2) / unit,
      w: r.width / unit,
      h: r.height / unit,
    }
  }
  const paper = map('.ps-drop'),
    middle = map('.brief-box'),
    btn = map('[value="generate"]')
  return {
    paper,
    btn,
    lines: [
      [paper.x, paper.y, paper.w],
      [paper.x, paper.y + paper.h, paper.w],
      [middle.x, middle.y, middle.w],
      [middle.x, middle.y + middle.h, middle.w],
      [btn.x, btn.y + btn.h / 2, btn.w],
    ],
  }
}

export function Breakaway({ finish, bind }: Pick<FilmState, 'finish' | 'bind'>) {
  const screen = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = screen.current!,
      root = canvas.parentElement!
    const c = canvas.getContext('2d')
    if (!c) {
      finish()
      return
    }
    let live = true,
      stop = () => {},
      targets: Targets
    let progress = 0,
      draw: ((f: number) => void) | undefined
    const fit = () => {
      resolution(canvas, innerWidth < 800 ? 1680000 : 2560000)
      targets = measure(root)
      draw?.(progress)
    }
    const observer = new ResizeObserver(fit)
    observer.observe(root.querySelector('.ps-form')!)
    observer.observe(canvas)
    const cues = [
      ['.studio-heading b', 4.88, 5.71],
      ['.studio-heading i', 4.99, 5.86],
      ['.studio-heading p span', 5.16, 5.96],
      ['.ps-material', 5.51, 5.62],
      ['.source-box', 5.35, 5.86],
      ['.brief-box', 5.41, 5.94],
      ['.ps-settings,.ps-agree,.deck-sample,.ps-submit small,[value="outline"]', 5.57, 6.03],
      ['[value="generate"]', 5.52, 6.04],
    ] as const
    const surfaces = cues.map(([q]) => root.querySelectorAll<HTMLElement>(q))
    function arrive(t: number) {
      cues.forEach(([, a, b], i) => {
        const remainder = 1 - ease(t, a, b)
        surfaces[i].forEach((node) => {
          if (i < 3) node.style.transform = 'translateY(' + remainder * 112 + '%)'
          else
            node.style.clipPath =
              i === 3 || i === 7
                ? 'inset(' + remainder * 50 + '% 0)'
                : 'inset(0 0 ' + remainder * 100 + '% 0)'
        })
      })
    }
    arrive(0)
    canvas.style.background = '#0d2d27'
    Promise.all([import('./race'), document.fonts.load('500 32px VSans').catch(() => {})])
      .then(([{ createRace }]) => {
        if (!live) return
        const race = createRace()
        fit()
        draw = (fraction: number) => {
          progress = fraction
          const t = race.duration * fraction
          c.clearRect(0, 0, canvas.width, canvas.height)
          race.draw(c, t, targets)
          canvas.style.background = t < 4.4 ? '#0d2d27' : 'transparent'
          arrive(t)
        }
        stop = bind(draw)
      })
      .catch(finish)
    return () => {
      live = false
      observer.disconnect()
      stop()
      surfaces.forEach((group) =>
        group.forEach((n) => {
          n.style.removeProperty('transform')
          n.style.removeProperty('clip-path')
        }),
      )
    }
  }, [finish, bind])
  return <canvas aria-hidden ref={screen} className="race" />
}
