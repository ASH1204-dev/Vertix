import { useLayoutEffect, useRef, useState } from 'react'
import { Expand, Minimize2, Minus, Plus, Scaling, MoveHorizontal } from 'lucide-react'
import { gsap } from 'gsap'
import { usePreferences } from '../hooks/Preferences'
import { SamplePage, examples } from './DeskSamples'
import './botanicalEnvelope.css'

type Props = {
  index: number
  requested: number
  visible: number
  onStored: (next: number) => void
  active?: string
  reveal: (id: string) => void
}

function smooth(p: number, start: number, end: number) {
  const u = Math.max(0, Math.min(1, (p - start) / (end - start)))
  return u * u * (3 - 2 * u)
}

// One reversible track, with zero travel until the hinge clears the pocket.
// All distances use the width of the work surface, including on a narrow desk.
function track(stage: HTMLElement) {
  const paper = stage.querySelector<HTMLElement>('.folio-travel')!
  const flap = stage.querySelector<HTMLElement>('.folio-flap')!
  const shade = stage.querySelector<HTMLElement>('.folio-cast')!
  const contact = stage.querySelector<HTMLElement>('.folio-contact')!
  const occlusion = stage.querySelector<HTMLElement>('.folio-occlusion')!
  let compact = stage.clientWidth < 620
  const resize = (width: number) => { compact = width < 620 }
  function draw(time: number) {
    const hinge = smooth(time, 0, .47)
    const flapAngle = -177 + hinge * 172
    const bend = Math.sin(hinge * Math.PI)
    flap.style.transform = `perspective(100cqw) rotateY(${flapAngle}deg) skewY(${bend * -2.2}deg)`
    // A flap crossing the vertical is edge-on. Put it behind the sheets as it opens.
    flap.style.zIndex = hinge < .5 ? '8' : '2'
    shade.style.transform = `scaleX(${Math.cos(flapAngle * Math.PI / 180) + bend * .55}) translateY(${.3 + bend * 2}cqw)`
    shade.style.zIndex = hinge < .5 ? '7' : '1'
    shade.style.opacity = String(.55 - .35 * bend)

    const t = Math.max(0, (time - .4) / .86)
    const glide = smooth(t, 0, compact ? .52 : .69)
    // In portrait, slide past the pocket before descending into the reading position.
    const expansion = smooth(t, compact ? .52 : .39, .98)
    const float = Math.sin(Math.PI * smooth(t, .12, 1))
    const width = compact ? 92 : 51
    const scale = (22.5 + expansion * (width - 22.5)) / width
    const x = compact
      ? 2 + 40 * glide - 38 * smooth(t, .595, .98)
      : 2 + 39.8 * glide + 4.8 * expansion
    const y = compact ? 21 + 87.8 * smooth(t, .43, .94) : 37 - 1.8 * float
    paper.style.transform = `translate(${x}cqw, calc(${y}cqw - 50%)) perspective(160cqw) rotateY(${float * -5.5}deg) rotateZ(${float * -1.85}deg) scale(${scale})`
    contact.style.transform = `translate(${.55 + float * 1.33}cqw, ${.75 + float * 2.3}cqw) scale(${1 - .032 * float})`
    contact.style.opacity = String((.7 - .3 * float) * smooth(t, .08, .7))
    occlusion.style.opacity = String(1 - smooth(t, .06, .6))
  }
  return { draw, resize }
}

export function BotanicalEnvelope({index, requested, visible, onStored, active, reveal}: Props) {
  const { reduced } = usePreferences()
  const stage = useRef<HTMLDivElement>(null)
  const time = useRef({ value: 0 })
  const [expanded, setExpanded] = useState(false)
  const example = examples[index]
  useLayoutEffect(() => {
    const node = stage.current!
    const moving = node.querySelector<HTMLElement>('.folio-travel')!
    const open = node.querySelector<HTMLButtonElement>('.folio-expand')!
    const frame = track(node)
    const position = time.current
    const changing = requested !== visible
    const target = changing ? Math.min(position.value, .4) : 1.26
    const finish = () => {
      if (changing) {
        onStored(requested)
      } else {
        moving.inert = false
        open.disabled = false
        node.dataset.phase = 'reading'
      }
    }
    moving.inert = true
    open.disabled = true
    node.dataset.phase = changing ? 'storing' : 'opening'
    const paint = () => frame.draw(position.value)
    let animation: gsap.core.Tween | undefined
    let frameId = 0
    if (reduced || target === position.value) {
      position.value = target
      paint()
      if (changing) frameId = requestAnimationFrame(finish)
      else finish()
    } else {
      paint()
      animation = gsap.to(position, {
        value: target,
        duration: Math.abs(position.value - target) * (changing ? .72 : 1),
        ease: 'none',
        onUpdate: paint,
        onComplete: finish,
      })
    }
    const size = new ResizeObserver(([entry]) => {
      frame.resize(entry.contentRect.width)
      paint()
    })
    size.observe(node)
    return () => {
      size.disconnect()
      cancelAnimationFrame(frameId)
      animation?.kill()
    }
  }, [requested, visible, reduced, onStored])

  return <section className="botanical-desk" aria-label="Document preview">
    <div className="folio-stage" ref={stage}>
      <div className="folio-envelope" aria-hidden>
        <div className="folio-back"/>
        <div className="folio-cast" />
        <div className="folio-flap"><div className="folio-liner"/><div className="folio-outer"/></div>
        <div className="folio-stack"><i/><i/><i/><i/></div>
        <div className="folio-pocket">
          <div className="folio-tucks"/>
          <div className="folio-card"/>
          <div className="folio-botany"/>
          <div className="folio-imprint">VERTIX</div>
        </div>
        <div className="folio-shadow"/>
      </div>
      <div className="folio-travel">
        <div className="folio-contact" />
        <div className="folio-page" key={index}>
          <SamplePage example={example} active={active} reveal={reveal}/>
          <div className="folio-occlusion"/>
        </div>
      </div>
      <button type="button" className="folio-expand" onClick={()=>setExpanded(true)}
        aria-label="Expand preview" aria-haspopup="dialog">
        {example.name}<Expand size={16} strokeWidth={1.6}/>
      </button>
    </div>
    {expanded && <Magnifier index={index} active={active} close={()=>setExpanded(false)} reveal={reveal}/>}
  </section>
}

function Magnifier({index, active, close, reveal}: Pick<Props,'index'|'active'|'reveal'> & { close:()=>void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [zoom, setZoom] = useState(1)
  const [wide, setWide] = useState(false)
  const example = examples[index]
  useLayoutEffect(()=>{
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  },[])
  const change = (delta:number) => setZoom(z => Math.min(4, Math.max(.5,z + delta)))
  const fit = (width:boolean) => { setWide(width); setZoom(1) }
  return <dialog ref={dialog} className="folio-reader" aria-label={example.name}
    onCancel={close} data-lenis-prevent
    onKeyDown={event=>{
      if(event.altKey || event.metaKey || event.ctrlKey)return
      if(event.key==='+' || event.key==='=')change(.25)
      if(event.key==='-')change(-.25)
      if(event.key==='0')fit(false)
    }}>
    <div className="folio-reader-controls">
      <span>{example.name}</span>
      <button type="button" aria-label="Fit to page" title="Fit to page (0)" onClick={()=>fit(false)}><Scaling size={18}/></button>
      <button type="button" aria-label="Fit to width" title="Fit to width" onClick={()=>fit(true)}><MoveHorizontal size={18}/></button>
      <button type="button" aria-label="Zoom out" title="Zoom out (−)" disabled={zoom<=.5} onClick={()=>change(-.25)}><Minus size={18}/></button>
      <button type="button" aria-label="Zoom in" title="Zoom in (+)" disabled={zoom>=4} onClick={()=>change(.25)}><Plus size={18}/></button>
      <button type="button" aria-label="Exit expanded view" title="Exit expanded view (Esc)" onClick={close}><Minimize2 size={18}/></button>
    </div>
    <div className="folio-reader-surface" tabIndex={0} role="region" aria-label="Document page">
      <div className="folio-page" style={{width:`calc(${wide?'100%':'min(100%, (100dvh - 104px) / 1.39)'} * ${zoom})`}}>
        <SamplePage example={example} active={active} reveal={id=>{close();reveal(id)}}/>
      </div>
    </div>
  </dialog>
}
