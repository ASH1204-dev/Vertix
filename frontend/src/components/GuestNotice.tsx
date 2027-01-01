import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, X } from 'lucide-react'
import { beginGuest, closePrompt, getPrompt, signInInstead, subscribePrompt } from '../services/guest'

export function GuestNotice(){
  const notice=useSyncExternalStore(subscribePrompt,getPrompt)
  const {pathname}=useLocation()
  const action=useRef<HTMLButtonElement>(null)
  const product=notice?.product
  useEffect(()=>()=>closePrompt(),[pathname])
  useEffect(()=>{
    if(!product)return
    const previous=document.activeElement
    const dismiss=(e:KeyboardEvent)=>{if(e.key==='Escape')closePrompt()}
    document.addEventListener('keydown',dismiss)
    action.current?.focus({preventScroll:true})
    return ()=>{
      document.removeEventListener('keydown',dismiss)
      if(previous instanceof HTMLElement && previous.isConnected)previous.focus({preventScroll:true})
    }
  },[product])
  if(!notice)return null
  return <aside role="dialog" aria-labelledby="guest-heading" aria-describedby="guest-message" className={'guest-notice '+product}>
    <button type="button" className="guest-close" aria-label="Close guest notice" onClick={()=>closePrompt()}><X size={18}/></button>
    <h2 id="guest-heading">You're working as a guest.</h2>
    <p id="guest-message">Your work won't be saved to your workspace. Sign in to keep your projects.</p>
    {notice.error && <p role="alert">{notice.error}</p>}
    <div><button type="button" ref={action} aria-busy={notice.busy} disabled={notice.busy} onClick={()=>void beginGuest()}>
      {notice.busy?'Opening session…':'Continue as guest'} <ArrowRight size={16}/></button>
      <Link to={product==='studio'?'/login?product=studio':'/login'} onClick={signInInstead}>Sign in</Link>
    </div>
    <small>Temporary session · 30 minutes · Non-sensitive files only</small>
  </aside>
}
