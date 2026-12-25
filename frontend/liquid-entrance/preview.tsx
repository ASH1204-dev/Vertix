import '@fontsource-variable/archivo'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/newsreader/standard-italic.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import 'lenis/dist/lenis.css'
import '../src/styles/base.css'
import '../src/styles/landing.css'
import '../src/styles/workspace.css'
import '../src/styles/experience.css'
import '../src/styles/motion.css'
import './preview.css'
import './chromatic.css'
import Lenis from 'lenis'
import { useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { App } from '../src/App'
import { gsap } from '../src/features/flip'
import { createLiquid } from './engine'
import type { LiquidConcept } from './engine'
import { chromaticSurface } from './chromatic'

const concepts = {
  refraction: { index:0, title:'Liquid Refraction', text:'Vertix',
    font:'400 368px "Plus Jakarta Sans Variable"', tracking:'-23px', hint:'Scroll to open the lens' },
  chromatic: { index:1, title:'Chromatic Fluid', text:'Vertix',
    font:'italic 400 395px "Newsreader Variable"', tracking:'-13px', hint:'Scroll to part the currents' },
  tide: { index:2, title:'Tidal Imprint', text:'vertix',
    font:'400 296px "Archivo Variable"', tracking:'27px', hint:'Scroll to drain the waterline' },
} satisfies Record<string,LiquidConcept>
type ConceptKey = keyof typeof concepts
const clamp = gsap.utils.clamp(0,1)
const ease = gsap.parseEase('sine.inOut')
const html = document.documentElement
const previewParams = new URLSearchParams(location.search)
const entranceOnly = previewParams.get('view') === 'entrance'
const sakuraFlow = entranceOnly && previewParams.get('theme') === 'sakura'
const useChromaticPalette = !sakuraFlow && previewParams.get('palette') === 'chromatic'
for (const [position, channels] of Object.entries(chromaticSurface)) {
  html.style.setProperty('--liquid-' + position, 'rgb(' + channels.join(' ') + ')')
}
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = element('liquid-stage'), canvas = element<HTMLCanvasElement>('liquid-canvas')
const shell = element('liquid-scroll'), home = element('liquid-home')
const title = element('liquid-title'), hint = element('liquid-hint')
const skip = element<HTMLButtonElement>('liquid-skip'), replay = element<HTMLButtonElement>('liquid-replay')
const entryActions = element('liquid-entry-actions')
const entrySkip = element<HTMLButtonElement>('liquid-entry-skip')
const gallery = document.querySelector<HTMLElement>('.liquid-gallery')!
const links = [...gallery.querySelectorAll<HTMLAnchorElement>('a')]
const instructions = gallery.querySelector<HTMLElement>('.liquid-instructions')!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const fine = matchMedia('(hover:hover) and (pointer:fine)')
const events = new AbortController()
const options = { passive:true, signal:events.signal }
const root = createRoot(home)
let front = true, travel = 0, frame = 0, lastPaint = 0, slow = 0, quality = 1
let lastProgress = -1, lastDistance = -1, lastFront = false
let nowConcept: ConceptKey = 'refraction'
let renderer: ReturnType<typeof createLiquid> | undefined
let pointer = { x:.5,y:.5,strength:0 }, target = { ...pointer }
const smooth = (value: number) => clamp(value)**2 * (3-2*clamp(value))
const sceneSize = sakuraFlow ? new ResizeObserver(() => { lastProgress = -1; schedule() }) : null

function positionSakura(p: number) {
  shell.classList.toggle('sakura-entry',p < 1)
  if (p >= 1) return
  const horizon = home.querySelector<HTMLElement>('.horizon')
  const logo = home.querySelector<HTMLElement>('.masthead .brand-nav > span:last-child')
  if (!horizon || !logo) return
  const w = innerWidth, h = innerHeight
  const sky = horizon.offsetHeight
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
  entryActions.style.opacity = String(1-smooth(p/.2))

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

function updatePalette() {
  if (useChromaticPalette && front && nowConcept === 'chromatic') html.dataset.liquidPalette = 'chromatic'
  else delete html.dataset.liquidPalette
}

function schedule() {
  if (!frame && !document.hidden) frame = requestAnimationFrame(update)
}

function update(time: number) {
  frame = 0
  const distance = front && !reduced.matches && (!sakuraFlow || html.dataset.experience === 'sakura') ? travel : 0
  const y = Math.max(0,window.scrollY)
  const progress = distance ? clamp(y/distance) : 1
  const showing = front && progress < 1
  if (lastProgress !== progress || lastDistance !== distance || lastFront !== front) {
    lastProgress = progress
    lastDistance = distance
    lastFront = front
    if (sakuraFlow) positionSakura(progress)
    shell.style.setProperty('--liquid-travel',distance+'px')
    shell.style.setProperty('--liquid-offset',Math.min(0,y-distance)+'px')
    gallery.style.setProperty('--liquid-progress',String(progress))
    stage.style.setProperty('--liquid-progress',String(progress))
    stage.hidden = !showing
    gallery.hidden = entranceOnly || !front
    entryActions.hidden = !entranceOnly || !showing || (sakuraFlow && progress > .23)
    home.inert = showing
    skip.hidden = !showing
    replay.hidden = reduced.matches
    instructions.hidden = !showing
  }
  if (!showing || !renderer) { lastPaint = 0; return }
  if (!lastPaint || time-lastPaint >= 28) {
    if (lastPaint && time-lastPaint > 65 && time-lastPaint < 220) slow++
    else slow = Math.max(0,slow-1)
    if (slow >= 10 && quality > .57) { quality *= .78; renderer.resize(quality); slow = 0 }
    lastPaint = time
    pointer = {
      x:pointer.x+(target.x-pointer.x)*.18, y:pointer.y+(target.y-pointer.y)*.18,
      strength:pointer.strength+(target.strength-pointer.strength)*.16,
    }
    renderer.draw(sakuraFlow ? progress : ease(progress),time*.001,pointer.x,pointer.y,pointer.strength,
      useChromaticPalette && nowConcept === 'chromatic' && html.dataset.experience !== 'sakura')
  }
  schedule()
}

function resize() {
  travel = Math.round(sakuraFlow
    ? innerWidth < 768 ? gsap.utils.clamp(190,260,innerHeight*.28) : gsap.utils.clamp(300,400,innerHeight*.4)
    : innerHeight*(innerWidth < 760 ? .91 : 1.1))
  lastProgress = -1
  renderer?.resize(quality)
  schedule()
}

async function loadWord(key: ConceptKey) {
  try { await document.fonts.load(concepts[key].font,concepts[key].text) } catch { /* Keep the available font. */ }
  if (key === nowConcept) { renderer?.setWord(concepts[key]); lastProgress = -1; schedule() }
}

function choose(key: ConceptKey) {
  nowConcept = key
  const concept = concepts[key]
  stage.dataset.concept = key
  updatePalette()
  title.textContent = concept.title
  hint.textContent = concept.hint
  links.forEach(link => {
    if (new URL(link.href).searchParams.get('concept') === key) link.setAttribute('aria-current','page')
    else link.removeAttribute('aria-current')
  })
  renderer?.setWord(concept)
  void loadWord(key)
  window.scrollTo({top:0,behavior:'instant'})
  schedule()
}

function readConcept(): ConceptKey {
  if (entranceOnly) return 'chromatic'
  const name = new URLSearchParams(location.search).get('concept')
  return name && Object.hasOwn(concepts,name) ? name as ConceptKey : 'refraction'
}

function connectRenderer() {
  try {
    renderer = createLiquid(canvas,sakuraFlow)
    renderer.setWord(concepts[nowConcept])
    stage.dataset.webgl = ''
  } catch { delete stage.dataset.webgl }
  resize()
}

function disableRenderer() {
  renderer?.dispose()
  renderer = undefined
  delete stage.dataset.webgl
}

for (const link of links) link.addEventListener('click',event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  const next = new URL(link.href)
  if (previewParams.get('theme') === 'bauhaus') next.searchParams.set('theme','bauhaus')
  if (useChromaticPalette) next.searchParams.set('palette','chromatic')
  history.replaceState(null,'',next)
  choose(readConcept())
}, { signal:events.signal })

function skipEntrance() {
  // Cancel any reversing wheel momentum before handing focus to the page.
  Lenis.get(html)?.reset()
  home.inert = false
  window.scrollTo({top:travel,behavior:'instant'})
  const main = home.querySelector<HTMLElement>('main')
  if (main) { main.tabIndex = -1; main.focus({preventScroll:true}) }
  schedule()
}
skip.addEventListener('click',skipEntrance,options)
entrySkip.addEventListener('click',skipEntrance,options)
replay.addEventListener('click',() => choose(nowConcept),options)
window.addEventListener('scroll',schedule,options)
window.addEventListener('resize',resize,options)
window.addEventListener('pointermove',event => {
  if (fine.matches && event.pointerType !== 'touch') target = {x:event.clientX/innerWidth,y:1-event.clientY/innerHeight,strength:1}
},options)
window.addEventListener('blur',() => { target.strength = 0 },options)
document.addEventListener('pointerleave',() => { target.strength = 0 },options)
document.addEventListener('visibilitychange',schedule,options)
reduced.addEventListener('change',() => {
  if (reduced.matches) disableRenderer()
  else { connectRenderer(); void loadWord(nowConcept) }
  schedule()
},options)
canvas.addEventListener('webglcontextlost',event => {
  event.preventDefault()
  disableRenderer()
}, { signal:events.signal })
canvas.addEventListener('webglcontextrestored',() => {
  if (!reduced.matches) connectRenderer()
},options)

function RevealPage() {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    front = pathname === '/'
    if (front && sceneSize) {
      home.querySelectorAll('.horizon,.masthead .brand-nav').forEach(el => sceneSize.observe(el))
      lastProgress = -1
    }
    updatePalette()
    schedule()
    return () => sceneSize?.disconnect()
  },[pathname])
  return <App />
}

if (sakuraFlow) {
  // Scope the initial experience to this preview. The site's switcher owns persistence.
  html.dataset.experience = 'sakura'
  stage.dataset.flow = 'sakura'
  shell.classList.toggle('sakura-entry',!reduced.matches)
  entrySkip.setAttribute('aria-label','Skip intro')
  entrySkip.textContent = 'Scroll to enter'
  document.title = 'Vertix — Sakura Chromatic Flow'
} else if (previewParams.get('theme') !== 'bauhaus') {
  try {
    if (localStorage.getItem('vertix-experience') === 'sakura') html.dataset.experience = 'sakura'
  } catch { /* Use the default experience. */ }
}
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
choose(readConcept())
resize()
if (!reduced.matches) connectRenderer()
root.render(<MemoryRouter><RevealPage /></MemoryRouter>)

if (import.meta.hot) import.meta.hot.dispose(() => {
  events.abort()
  cancelAnimationFrame(frame)
  disableRenderer()
  delete html.dataset.liquidPalette
  root.unmount()
})
