import { useLayoutEffect, useRef, useState } from 'react'
import { usePreferences } from '../../hooks/Preferences'

const key = 'vertix-intro-19'
function firstVisit() {
  try { return sessionStorage.getItem(key) !== 'seen' } catch { return true }
}
function remember() {
  try { sessionStorage.setItem(key,'seen') } catch { /* storage is optional */ }
}
function ramp(p:number, start:number, end:number) {
  const t = Math.min(1,Math.max(0,(p-start)/(end-start)))
  return t*t*(3-2*t)
}

export function useEntrance() {
  const root = useRef<HTMLDivElement>(null)
  const { reduced, preferences } = usePreferences()
  const [initial, finish] = useState(firstVisit)
  const active = initial && !reduced && preferences.motion === 'system'

  useLayoutEffect(() => {
    const host = root.current!
    if (!active && initial) finish(false)
    const stage = host.querySelector<HTMLElement>('.vx-stage')!
    const foot = host.querySelector<HTMLElement>('.vx-end')!
    const control = host.querySelector<HTMLButtonElement>('.vx-skip')!
    const logo = host.querySelector<SVGSVGElement>('.vx-mark')!
    const slot = host.querySelector<HTMLElement>('.vx-home')!
    const nav = host.querySelector<HTMLElement>('.vx-nav')!
    const worlds = host.querySelector<HTMLElement>('.vx-worlds')!
    const cut = logo.querySelector('rect')!
    const rows = Array.from(logo.querySelectorAll<SVGPathElement>('.vx-lines path'))
    const signal = new AbortController()
    let w=0,h=0,travel=1,x=0,y=0,final=0,frame=0,previous=-1
    let lastTime=0, lastCount=rows.filter(row=>row.getAttribute('visibility')==='visible').length, saved=false
    cut.setAttribute('y',String(lastCount*10))
    function draw(now=0) {
      frame=0
      const target=active ? Math.min(1, Math.max(0,window.scrollY/travel)) : 1
      // Ease wheel detents without intercepting native scrolling, touch or keys.
      const delta=target-previous
      const elapsed=lastTime ? Math.min(46,now-lastTime) : 16
      const p=now && previous>=0 && Math.abs(delta)>.0005
        ? target-delta*Math.exp(-elapsed/38) : target
      lastTime=p===target ? 0 : now
      if (p!==target) frame=requestAnimationFrame(draw)
      if (previous===p) return
      previous=p
      const grow = ramp(p,0,.345), dock = ramp(p,.55,.98)
      const expand = Math.min(w*.928,h*3.1)
      const compact = Math.min(294,w*.52)
      const size = (compact+(expand-compact)*grow)*(1-dock) + final*dock
      const cx = w*.5+(x+final/2-w*.5)*dock
      const cy = h*.5+(y+final*95/931-h*.5)*dock
      const stretch = 1 + grow*(1-dock)*.27
      logo.style.width = p>=.985 ? final+'px' : ''
      logo.style.height = p>=.985 ? final*190/931+'px' : ''
      logo.style.transform = p>=.985 ? 'translate('+x+'px,'+y+'px)' : 'translate3d('+cx+'px,'+cy+'px,0) scale('+size/931+','+size*stretch/931+') translate(-50%,-50%)'

      // Replace each slice with its outline as the cut travels down the lettering.
      const ink = ramp(p,.3,.51)*(1-ramp(p,.568,.785))
      const count = Math.round(19*ink)
      if (count!==lastCount) {
        cut.setAttribute('y',String(count*10))
        for (let i=Math.min(count,lastCount);i<Math.max(count,lastCount);i++)
          rows[i].setAttribute('visibility',i<count?'visible':'hidden')
        lastCount=count
      }
      for (let i=0;i<count;i++) {
        const fill=String(1-ramp(p,.335+i*.006,.427+i*.006)+ramp(p,.564,.719))
        if (rows[i].getAttribute('fill-opacity')!==fill) rows[i].setAttribute('fill-opacity',fill)
      }
      host.style.setProperty('--opening',String(ramp(p,.39,.885)))
      host.style.setProperty('--copy',String(ramp(p,.73,.963)))
      host.style.setProperty('--papers',String(ramp(p,.63,.965)))
      control.style.opacity=String(1-ramp(p,.02,.2))
      const ready=p>=.985
      if (host.dataset.ready!==String(ready)) {
        control.hidden=ready
        foot.inert=worlds.inert=nav.inert=slot.inert=!ready
        host.dataset.ready=String(ready)
        if (ready && !saved) { remember(); saved=true }
      }
      if (host.hasAttribute('data-sky') !== (p>.96)) {
        host.toggleAttribute('data-sky',p>.96)
        host.dispatchEvent(new Event('skychange'))
      }
    }
    function measure() {
      const box=slot.getBoundingClientRect()
      const bounds=stage.getBoundingClientRect()
      w=bounds.width; h=bounds.height
      x=box.left-bounds.left; y=box.top-bounds.top; final=box.width
      travel=Math.max(1,host.offsetHeight-h)
      cancelAnimationFrame(frame)
      previous=-1
      draw()
    }
    function update() { if(!frame) frame=requestAnimationFrame(draw) }
    function enter() {
      window.scrollTo({top:Math.ceil(travel),behavior:'instant'})
      cancelAnimationFrame(frame)
      draw()
      worlds.querySelector('a')?.focus({preventScroll:true})
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    observer.observe(slot)
    if(active) {
      const opts={signal:signal.signal}
      control.addEventListener('click', enter, opts)
      window.addEventListener('scroll',update,{...opts,passive:true})
      window.addEventListener('keydown',event => {
        if (!control.hidden && ['Enter','Escape',' '].includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault()
          enter()
        }
      },opts)
    }
    return () => { signal.abort(); observer.disconnect(); cancelAnimationFrame(frame) }
  }, [active, initial])
  return {root,active,reduced: reduced || preferences.motion === 'subtle'}
}
