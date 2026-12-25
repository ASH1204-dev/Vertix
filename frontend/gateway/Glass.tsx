import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type { createLiquid } from '../liquid-entrance/engine'

const concept = {index:1,title:'Chromatic Fluid',text:'Vertix',
  font:'italic 350 395px "Newsreader Variable"',tracking:'-13px',hint:''}

export function Glass({scroll, simple}:{scroll:RefObject<number>,simple:boolean}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const node = canvas.current!
    if(simple) return
    const events = new AbortController()
    const signal = events.signal
    let liquid: ReturnType<typeof createLiquid> | undefined
    const split = !!node.closest('.concept-a')
    const end = split ? .98 : .685
    let id=0, last=0, slow=0, quality=.91
    let x=.5,y=.5,tx=x,ty=y,energy=0
    const schedule = () => {
      if(!id && !document.hidden && !signal.aborted && scroll.current<end) id=requestAnimationFrame(draw)
    }
    function draw(now:number) {
      id=0
      if(!liquid || document.hidden || scroll.current>=end) return
      if(now-last>30 || last===0) {
        slow=now-last>46 && now-last<250 ? slow+1 : Math.max(0,slow-1)
        if(slow>=4 && quality>.58){quality*=.72;liquid.resize(quality);slow=0}
        x+=(tx-x)*.16
        y+=(ty-y)*.16
        energy*=.94
        liquid.draw(split ? Math.min(.97,scroll.current) : 0,now*.001,x,y,energy,false)
        node.dataset.active=''
        last=now
      }
      schedule()
    }
    async function start(){
      const [{createLiquid}]=await Promise.all([import('../liquid-entrance/engine'),document.fonts.load(concept.font,'Vertix')])
      if(signal.aborted)return
      liquid=createLiquid(node)
      liquid.setWord(concept)
      liquid.resize(quality)
      schedule()
    }
    void start().catch(()=>liquid?.dispose())
    window.addEventListener('resize',()=>{liquid?.resize(quality);schedule()},{signal})
    window.addEventListener('pointermove',e=>{tx=e.clientX/innerWidth;ty=1-e.clientY/innerHeight;energy=.8},{signal})
    window.addEventListener('scroll',()=>{if(!id)id=requestAnimationFrame(draw)},{signal,passive:true})
    document.addEventListener('visibilitychange',schedule,{signal})
    node.addEventListener('webglcontextlost',()=>{delete node.dataset.active;events.abort();cancelAnimationFrame(id)},{signal})
    return ()=>{events.abort();cancelAnimationFrame(id);liquid?.dispose();delete node.dataset.active}
  },[scroll,simple])
  return <div className="glass"><canvas ref={canvas} aria-hidden="true"/><h1>Vertix</h1></div>
}
