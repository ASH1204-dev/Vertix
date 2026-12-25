import '@fontsource-variable/archivo'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/newsreader/standard-italic.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import 'lenis/dist/lenis.css'
import '../src/styles/base.css'
import '../src/styles/landing.css'
import '../src/styles/workspace.css'
import '../src/styles/experience.css'
import '../src/styles/motion.css'
import './style.css'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { ArrowDown, ArrowUpRight, ArrowLeft } from 'lucide-react'
import { gsap } from 'gsap'
import Lenis from 'lenis'
import { PreferencesProvider, usePreferences } from '../src/hooks/Preferences'
import { useMedia } from '../src/hooks/useMedia'
import { Contours, Papers, Planet, Slides } from './Artwork'
import { Glass } from './Glass'

const concept = new URLSearchParams(location.search).get('concept')?.toLowerCase()
const variant = concept==='b'||concept==='c'?concept:'a'
document.title = 'Vertix · '+({a:'Liquid Bifurcation',b:'Two Worlds',c:'Paper to Canvas'})[variant]
const loadDocument = () => import('../src/App').then(m=>({default:m.App}))
const loadStudio = () => import('./Studio')
const Documents = lazy(loadDocument)
const Studio = lazy(loadStudio)
const Landscape = lazy(()=>import('../src/features/sakura/Landscape'))
const router = createMemoryRouter([{path:'*',element:<Documents/>}])
const editor = createMemoryRouter([{path:'*',element:<Studio/>}])
const names=['Document Extraction','Presentation Studio'] as const
type Side = 0|1
const clamp=gsap.utils.clamp(0,1)

function Portal({open,returnTo}:{open:(side:Side)=>void,returnTo?:Side}){
  const panel=useRef<HTMLDivElement>(null)
  const scroll=useRef(0)
  const {reduced,preferences}=usePreferences()
  const small=useMedia('(max-width: 760px) and (orientation:portrait)')
  const simple=reduced||preferences.motion!=='system'||navigator.hardwareConcurrency<=4
  const [entered,setEntered]=useState(reduced||returnTo!==undefined)
  const enter=useRef<()=>void>(()=>{})
  const [active,setActive]=useState<Side>()
  useLayoutEffect(()=>{
    const root=panel.current!
    const surface=root.querySelector<HTMLElement>('.surface')!
    const choices=root.querySelectorAll<HTMLButtonElement>('.choice')
    const events=new AbortController()
    const signal=events.signal
    const lenis=simple?null:new Lenis({lerp:.16,autoRaf:true,syncTouch:false})
    let distance=0, previous=-1, last=0, timer=0
    const wave=root.querySelector<SVGPathElement>('.divide')
    const easeTravel=gsap.parseEase('sine.inOut')
    const ready = () => choices[0].focus({preventScroll:true})
    const paint=()=>{
      const p=reduced?1:clamp(scrollY/distance)
      if(p===previous)return
      const now=performance.now()
      const speed=previous<0||simple?0:gsap.utils.clamp(-1,1,(p-previous)*80/Math.max(16,now-last))
      last=now
      previous=scroll.current=p
      const travel=easeTravel(p)
      surface.style.setProperty('--p',String(p))
      surface.style.setProperty('--q',String(travel))
      surface.style.setProperty('--show',String(clamp((p-.45)*2.1)))
      surface.style.setProperty('--intro',String(1-clamp(p*3)))
      if(wave)wave.setAttribute('d','M0 0H.5C'+(.95-.34*travel+speed*.04)+' .36 '+(.06+.32*travel)+' .63 .5 1H0Z')
      setEntered(p>.76)
    }
    function measure(){
      const end=previous===1||previous===-1&&returnTo!==undefined
      distance=Math.max(1,root.offsetHeight-innerHeight)
      if(end||reduced)window.scrollTo(0,distance)
      previous=-1
      lenis?.resize()
      paint()
    }
    enter.current=()=>{
      if(lenis)lenis.scrollTo(distance,{duration:.5,onComplete:ready})
      else {window.scrollTo(0,distance);flushSync(paint);ready()}
    }
    function track(){
      paint()
      clearTimeout(timer)
      if(!simple && scroll.current>.73 && scroll.current<1)timer=window.setTimeout(()=>lenis?.scrollTo(distance,{duration:.17}),180)
    }
    measure()
    if(returnTo!==undefined)choices[returnTo].focus({preventScroll:true})
    window.addEventListener('resize',measure,{signal})
    window.addEventListener('scroll',track,{signal,passive:true})
    return ()=>{events.abort();lenis?.destroy();clearTimeout(timer)}
  },[reduced,returnTo,simple])
  function warm(side:Side){
    setActive(side)
    if(side===0)void loadDocument()
    else void loadStudio()
  }
  return <div ref={panel} className={'gateway concept-'+variant} data-simple={simple} data-entered={entered}>
    <div className="surface" data-active={entered?active:undefined}>
      <svg width="0" height="0" aria-hidden="true" style={{position:'absolute'}}><defs>
        <clipPath id="boundary" clipPathUnits="objectBoundingBox"><path className="divide" d="M0 0H.5V1H0Z"/></clipPath>
      </defs></svg>
      <div className="ground sky-right">{variant==='b' && <><Planet/><span className="stars"/></>}</div>
      <div className="ground sky-left">{variant==='b' && !simple && <Suspense fallback={null}><Landscape compact={small||simple}/></Suspense>}</div>
      {variant==='a'&& <Contours/>}
      <div className="choices" inert={!entered} onPointerLeave={()=>setActive(undefined)}>
        {([0,1] as const).map(side=><button key={side} className={'choice product-'+side} type="button"
          aria-label={names[side]} onFocus={()=>warm(side)} onBlur={()=>setActive(undefined)}
          onPointerEnter={event=>{if(event.pointerType==='mouse')warm(side)}}
          onPointerMove={e=>{
            if(e.pointerType!=='mouse'||simple)return
            const box=e.currentTarget.getBoundingClientRect()
            const style=e.currentTarget.style
            style.setProperty('--dx',String((e.clientX-box.left)/box.width-.5))
            style.setProperty('--dy',String((e.clientY-box.top)/box.height-.5))
          }}
          onClick={()=>open(side)}>
          <span className="art">{side===0?<Papers/>:<Slides/>}</span>
          <span className="choice-name"><span>{side?'Presentation':'Document'} <em>{side?'Studio':'Extraction'}</em></span><ArrowUpRight strokeWidth={1.5}/></span>
        </button>)}
      </div>
      <Glass scroll={scroll} simple={simple}/>
      <div className="noise"/>
      <span className="signature" aria-hidden="true">Vertix</span>
      {!entered && <button type="button" className="discover" onClick={()=>enter.current()}>Scroll to explore <ArrowDown size={16}/></button>}
    </div>
  </div>
}

function Gateway(){
  const [product,setProduct]=useState<Side>()
  const [last,remember]=useState<Side>()
  const {reduced}=usePreferences()
  const transition=useRef<ViewTransition | null>(null)
  const back=useRef<HTMLButtonElement>(null)
  function change(side?:Side){
    const pending = document.querySelector('.destination .ps-editor,.destination .draft-editable,.destination .atelier fieldset:disabled,.atelier .file-label + button,.atelier textarea:not(:placeholder-shown)')
    if(product!==undefined && side===undefined && pending && !window.confirm('Return to products and leave this work?'))return
    transition.current?.skipTransition()
    const key=side??product
    const html=document.documentElement
    function apply(){
      if(side===0){
        html.dataset.experience='sakura'
        try{if(localStorage.getItem('vertix-experience')==='bauhaus')html.dataset.experience='bauhaus'}catch{/* session defaults */}
        void router.navigate('/')
      }
      if(side===undefined)delete html.dataset.experience
      window.scrollTo(0,0)
      flushSync(()=>{if(side!==undefined)remember(side);setProduct(side)})
      back.current?.focus({preventScroll:true})
    }
    if(!document.startViewTransition||reduced||navigator.hardwareConcurrency<=4){apply();return}
    html.dataset.crossing=String(key)
    const current=document.startViewTransition(apply)
    transition.current=current
    void current.finished.finally(()=>{if(transition.current===current){delete html.dataset.crossing;transition.current=null}})
  }
  useEffect(()=>{
    if(product===undefined)return
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog:modal')&&
        !(e.target instanceof HTMLElement && e.target.matches('input,textarea,select')))change()
    }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  })
  if(product===undefined)return <Portal open={change} returnTo={last}/>
  return <div className="destination" data-side={product}>
    <Suspense fallback={<div className="await-product">{product===0?<Papers/>:<Slides/>}</div>}>
      <RouterProvider router={product===0?router:editor}/>
    </Suspense>
    <button type="button" className="return" ref={back} onClick={()=>change()}><ArrowLeft size={16}/>Products</button>
  </div>
}
history.scrollRestoration='manual'
createRoot(document.getElementById('root')!).render(<PreferencesProvider><Gateway/></PreferencesProvider>)
