import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, Copy } from 'lucide-react'
import { useTiming } from '../hooks/motion'
import { notices } from '../hooks/notices'
import type { Notice } from '../hooks/notices'

export function Swap({ text }: { text:string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const previous = useRef(text)
  const { duration } = useTiming()
  useLayoutEffect(() => {
    const node = ref.current!
    const old = previous.current
    previous.current = text
    if (!duration || old === text) return
    // Keep the outgoing label out of the accessibility tree.
    const ghost = node.lastElementChild as HTMLElement
    ghost.dataset.old = old
    const timing = { duration:duration*850, easing:'ease-out' }
    const incoming = node.firstElementChild!.animate([
      { opacity:0, filter:'blur(2px)', transform:'translateY(.32em)' },
      { opacity:1, filter:'blur(0px)', transform:'translateY(0)' },
    ],timing)
    const outgoing = ghost.animate([
      { opacity:.8 }, { opacity:0, filter:'blur(2px)', transform:'translateY(-.32em)' },
    ],{...timing,duration:duration*600})
    return () => { incoming.cancel(); outgoing.cancel(); delete ghost.dataset.old }
  },[text,duration])
  return <span ref={ref} className="state-swap"><span>{text}</span><i aria-hidden="true" /></span>
}

export function Tick() {
  return <svg aria-hidden="true" className="motion-tick" viewBox="0 0 20 20" width="17" height="17">
    <path d="M3 10.5 8 15 17 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength="1"/>
  </svg>
}

export function CopyIcon({ copied }: { copied:boolean }) {
  const [last,setLast] = useState(false)
  useEffect(() => {
    if (!copied) return
    const start = requestAnimationFrame(() => setLast(true))
    const timer = window.setTimeout(() => setLast(false),1600)
    return () => { cancelAnimationFrame(start); clearTimeout(timer) }
  },[copied])
  return copied && last ? <Tick /> : <Copy size={15} className="icon-in" />
}

export { notify } from '../hooks/notices'

export function Toasts() {
  const [item,setItem] = useState<Notice>()
  const [closing,close] = useState(false)
  useEffect(() => {
    let hide:number, remove:number
    const cancel = () => { clearTimeout(hide); clearTimeout(remove) }
    const receive = (event:Event) => {
      cancel()
      close(false)
      setItem((event as CustomEvent<Notice>).detail)
      hide = window.setTimeout(() => close(true),2300)
      remove = window.setTimeout(() => setItem(undefined),2540)
    }
    notices.addEventListener('notice',receive)
    return () => { notices.removeEventListener('notice',receive); cancel() }
  },[])
  // Operations announce through their existing inline status or alert.
  return item && <div aria-hidden="true" className="motion-toast" data-closing={closing} data-error={item.error}>
    {item.error ? <AlertTriangle size={16}/> : <Tick/>}<Swap text={item.text}/>
  </div>
}

export function Skeleton({ label, kind = 'fields' }: { label:string; kind?:'page'|'fields'|'card' }) {
  return <div className={'skeleton skeleton-'+kind} role="status">
    <span className="sr-only">{label}</span>
    {Array.from({length:kind === 'page' ? 9 : 5},(_,i) => <i key={i} />)}
  </div>
}

export function PageLoader() {
  return <div className="viewer-stage"><Skeleton kind="page" label="Opening document preview…" /></div>
}

export function HoldConfirm({ children, busy, confirm }: { children:ReactNode; busy:boolean; confirm:()=>Promise<void> }) {
  const timer = useRef<number>(undefined)
  const pending = useRef(false)
  const [holding,setHolding] = useState(false)
  const [hint,setHint] = useState(false)
  const { reduced } = useTiming()
  function cancel() {
    clearTimeout(timer.current)
    timer.current = undefined
    setHolding(false)
  }
  useEffect(() => {
    window.addEventListener('blur',cancel)
    document.addEventListener('visibilitychange',cancel)
    return () => {
      window.removeEventListener('blur',cancel)
      document.removeEventListener('visibilitychange',cancel)
      clearTimeout(timer.current)
    }
  },[])
  async function submit() {
    if (busy || pending.current) return
    cancel()
    pending.current = true
    try { await confirm() } finally { pending.current = false }
  }
  return <button type="button" className="button danger hold-confirm" title="Hold for 1.2 seconds or press Enter" data-holding={holding} disabled={busy}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0 || timer.current !== undefined || pending.current) return
      const button = event.currentTarget
      button.focus({preventScroll:true})
      button.setPointerCapture(event.pointerId)
      setHolding(true)
      setHint(false)
      timer.current = window.setTimeout(() => {
        if (document.activeElement === button && button.isConnected && !document.hidden) void submit()
        else cancel()
      },1200)
    }}
    onPointerMove={event => {
      if (timer.current === undefined) return
      const r = event.currentTarget.getBoundingClientRect()
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) cancel()
    }}
    onKeyDown={event => {
      if (event.repeat || timer.current !== undefined) {
        if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
      }
      if (event.key === 'Escape') cancel()
    }}
    onBlur={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel} onPointerUp={cancel}
    onContextMenu={event => event.preventDefault()}
    onClick={event => {
      if (event.detail === 0) void submit()
      else setHint(true)
    }}>
    <span>{busy ? 'Working…' : <>Hold to {children}</>}</span>
    <span className="sr-only">Hold for 1.2 seconds or press Enter to confirm.</span>
    <small aria-hidden="true">{holding && reduced ? 'Holding…' : hint ? 'Hold 1.2 s' : '1.2 s'}</small>
  </button>
}
