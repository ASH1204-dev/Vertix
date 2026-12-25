import { useLayoutEffect, useRef } from 'react'
import Lenis from 'lenis'
import type { createWater } from './water'
import './entrance.css'

const clamp = (value: number) => Math.max(0,Math.min(1,value))
const smooth = (value: number) => clamp(value)**2 * (3-2*clamp(value))

export default function SakuraEntrance({ active }: { active: boolean }) {
  const word = useRef<HTMLDivElement>(null)
  const dismissed = useRef(false)
  useLayoutEffect(() => {
    if (!active) dismissed.current = true
    const shell = word.current?.parentElement
    if (!dismissed.current && shell) return enter(shell)
  }, [active])
  if (!active) return null
  return <>
    <div ref={word} className="sakura-word" aria-hidden="true" hidden>
      <span>Vertix</span>
      <canvas />
    </div>
    <button type="button" className="sakura-skip" aria-label="Scroll to enter or skip intro" hidden>Scroll to enter</button>
  </>
}

function enter(shell: HTMLElement) {
  const home = shell.querySelector<HTMLElement>('.studio')!
  const horizon = home.querySelector<HTMLElement>('.horizon')
  const logo = home.querySelector<HTMLElement>('.masthead .brand-nav > span:last-child')
  if (!horizon || !logo) return
  const stage = shell.querySelector<HTMLElement>('.sakura-word')!
  const canvas = stage.querySelector('canvas')!
  const skip = shell.querySelector<HTMLButtonElement>('.sakura-skip')!
  const events = new AbortController()
  const options = { passive:true, signal:events.signal }
  const fine = matchMedia('(hover:hover) and (pointer:fine)')
  let renderer: ReturnType<typeof createWater> | undefined
  let travel = 0, frame = 0, lastPaint = 0, slow = 0, quality = 1, lastProgress = -1
  let pointer = { x:.5,y:.5,strength:0 }
  const target = { ...pointer }

  const position = (p: number) => {
    const w = innerWidth, h = innerHeight
    const sky = Math.max(1,horizon.offsetHeight)
    const box = logo.getBoundingClientRect()
    const top = box.top - home.getBoundingClientRect().top
    // The same sheet, tabs and landscape move together. Leave their layout boxes
    // alone so the existing canvas and scroll observers don't resize on every tick.
    const lift = Math.max(0,h + 105 - sky) * (1-p)**1.25
    const zoom = 1 + lift/sky
    const mobile = w < 768
    const framing = mobile ? sky*.69*3/w : (w <= 1060 ? 1.35 : 1) + lift*2.24/w
    const anchor = mobile ? .89 : .835
    shell.style.setProperty('--entry-lift',lift+'px')
    shell.style.setProperty('--sky-zoom',String(zoom))
    shell.style.setProperty('--sky-width',framing*100+'%')
    shell.style.setProperty('--entry-copy',String(smooth((p-.21)/.41)))
    shell.style.setProperty('--entry-nav',String(smooth((p-.5)/.34)))
    shell.style.setProperty('--entry-line',String(smooth((p-.68)/.2)))
    skip.style.opacity = String(1-smooth(p/.2))

    // Guide the word up first, then onto the measured navigation wordmark.
    const route = clamp(p/.89)
    const x = (box.left+box.width/2-w/2)*smooth(route)
    const y = (top+box.height*.37-h/2)*(1-(1-route)**2.1)
    const width = Math.min(w*(w < h ? .98 : .74),h*1.17)*(renderer?.inkWidth ?? .72)
    const scale = 1+(box.width/width-1)*smooth(route)
    const stretch = Math.sin(Math.PI*clamp(p/.38))
    const sx = scale*(1+.052*stretch)
    const sy = scale*(1-.035*stretch-.13*smooth(route))
    const upright = 15*smooth((p-.58)/.31)
    stage.style.transform = `translate3d(${x}px,${y}px,0) skewX(${upright}deg) scale(${sx},${sy})`
    // Hand off the aligned lettering a stroke at a time to avoid two superimposed logos.
    const handoff = smooth((p-.88)/.12)*1.3-.15
    const edge = 50+(handoff-.5)*width/w*100
    stage.style.maskImage = p < .88 ? '' :
      `linear-gradient(to right,transparent ${edge-3}%,black ${edge+3}%)`
    shell.style.setProperty('--entry-logo',handoff*100+'%')
    // Map the moving canvas back to the artwork's current crop and aspect.
    const imageHeight = (sky+lift)*(mobile ? .69 : 1)
    renderer?.setView(anchor+(.5+x/w-anchor)/framing,
      (sky+lift-h/2-y)/imageHeight,sx/framing,sy*h/imageHeight)
  }

  function schedule() {
    if (!frame && !document.hidden && !events.signal.aborted) frame = requestAnimationFrame(update)
  }

  function update(time: number) {
    frame = 0
    const progress = clamp(scrollY/travel)
    const showing = progress < 1
    if (progress !== lastProgress) {
      lastProgress = progress
      shell.classList.toggle('sakura-arriving',showing)
      home.inert = showing
      stage.hidden = skip.hidden = !showing
      skip.style.pointerEvents = progress > .2 ? 'none' : ''
      if (showing) position(progress)
    }
    if (!showing || !renderer || document.hidden) { lastPaint = 0; return }
    if (!lastPaint || time-lastPaint >= 28) {
      if (lastPaint && time-lastPaint > 65 && time-lastPaint < 220) slow++
      else slow = Math.max(0,slow-1)
      if (slow >= 10 && quality > .57) { quality *= .78; renderer.resize(quality); slow = 0 }
      lastPaint = time
      pointer = {
        x:pointer.x+(target.x-pointer.x)*.18, y:pointer.y+(target.y-pointer.y)*.18,
        strength:pointer.strength+(target.strength-pointer.strength)*.16,
      }
      renderer.draw(progress,time*.001,pointer.x,pointer.y,pointer.strength)
      if (!stage.hasAttribute('data-water')) stage.dataset.water = ''
    }
    schedule()
  }

  function measure() {
    const previous = travel
    travel = innerWidth < 768 ? Math.round(Math.max(190,Math.min(260,innerHeight*.28)))
      : Math.round(Math.max(300,Math.min(400,innerHeight*.4)))
    shell.style.setProperty('--entry-travel',travel+'px')
    if (previous && previous !== travel && scrollY >= previous) {
      scrollTo({ top:scrollY-previous+travel,behavior:'instant' })
      Lenis.get(document.documentElement)?.reset()
    }
    lastProgress = -1
    schedule()
  }

  function finish() {
    Lenis.get(document.documentElement)?.reset()
    scrollTo({ top:travel,behavior:'instant' })
    home.inert = false
    home.querySelector<HTMLElement>('.brand-link')?.focus({ preventScroll:true })
    schedule()
  }

  function restart() {
    scrollTo({ top:0,behavior:'instant' })
    Lenis.get(document.documentElement)?.reset()
    schedule()
  }

  async function connect() {
    try {
      const { createWater, wordFont } = await import('./water')
      await document.fonts.load(wordFont,'Vertix')
      if (events.signal.aborted) return
      renderer = createWater(canvas)
      renderer.setWord()
      renderer.resize(quality)
      lastProgress = -1
      schedule()
    } catch {
      // Keep the same scroll path and the CSS wordmark on devices without WebGL.
      disconnect()
    }
  }

  function disconnect() {
    renderer?.dispose()
    renderer = undefined
    delete stage.dataset.water
  }

  shell.classList.add('sakura-track')
  const restoration = history.scrollRestoration
  history.scrollRestoration = 'manual'
  restart()
  measure()
  cancelAnimationFrame(frame)
  update(performance.now())
  void connect()
  const observer = new ResizeObserver(measure)
  observer.observe(horizon)
  observer.observe(logo)
  window.addEventListener('resize',() => { renderer?.resize(quality); measure() },options)
  window.addEventListener('pageshow',event => {
    if (event.persisted) restart()
  },options)
  window.addEventListener('scroll',schedule,options)
  window.addEventListener('pointermove',event => {
    if (home.inert && fine.matches && event.pointerType !== 'touch') {
      target.x = event.clientX/innerWidth
      target.y = 1-event.clientY/innerHeight
      target.strength = 1
    }
  },options)
  window.addEventListener('blur',() => { target.strength = 0 },options)
  document.addEventListener('pointerleave',() => { target.strength = 0 },options)
  document.addEventListener('visibilitychange',schedule,options)
  skip.addEventListener('click',finish,options)
  window.addEventListener('keydown',event => {
    if (home.inert && event.key === 'Escape') finish()
  },options)
  canvas.addEventListener('webglcontextlost',event => {
    event.preventDefault()
    disconnect()
  },{ signal:events.signal })
  canvas.addEventListener('webglcontextrestored',connect,options)

  return () => {
    events.abort()
    history.scrollRestoration = restoration
    observer.disconnect()
    cancelAnimationFrame(frame)
    disconnect()
    home.inert = false
    stage.hidden = skip.hidden = true
    const top = Math.max(0,scrollY-travel)
    shell.classList.remove('sakura-track','sakura-arriving')
    if (shell.isConnected) {
      scrollTo({ top,behavior:'instant' })
      Lenis.get(document.documentElement)?.reset()
    }
  }
}
