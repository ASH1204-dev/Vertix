import type { ReactNode } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { Menu, X, ArrowUpRight, LibraryBig, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Brand } from './Brand'
import { LightSwitch } from './LightSwitch'
import { Dialog } from './Dialog'
import { useAccount } from '../services/account'
import { demoMode, onlineMode } from '../services/workspace'

export function Masthead({children}:{children?:ReactNode}) {
  const {pathname}=useLocation()
  const {session,ready}=useAccount()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const atlas=pathname==='/atlas'
  const studio=pathname==='/presentations'
  const signed=!!session?.user.email_confirmed_at
  const account=studio?'/login?product=studio':'/login'
  const close=()=>setOpen(false)
  const library=<Link className="atlas-library" to={studio && onlineMode && !signed ? account : '/workspace'} onClick={close}>
    {!studio && <LibraryBig size={16}/>}Workspace{studio && <ArrowUpRight size={16}/>}
  </Link>
  function navigation() {
    return <nav className="atlas-nav" aria-label="Main">
      <Link to="/" state={{gateway:true}} onClick={close}><Undo2 size={15}/>{atlas?'Home':'Gateway'}</Link>
      {atlas ? <>
        <Link to="/workspace/new" state={{cinematic:'focus'}} onClick={close}>Document Extraction</Link>
        <Link to="/presentations" state={{cinematic:'breakaway'}} onClick={close}>Presentation Studio</Link>
      </> : studio ? library : <>
        <NavLink to="/workspace/new" end onClick={close}>Extract</NavLink>
        {!demoMode && <NavLink to="/workspace/transform" onClick={close}>Transform</NavLink>}
        {library}
      </>}
    </nav>
  }
  return <header className={'atlas-head '+(atlas?'':studio?'studio-nav':'archive-nav')}>
    <div className="atlas-width">
      {atlas?<Link to="/" aria-label="Vertix home"><Brand/></Link>:<span aria-hidden="true" className="mark-reserve"/>}
      {navigation()}
      <div className="atlas-controls">
        {children}
        <LightSwitch/>
        {atlas?library:onlineMode && ready && (signed ?
          <Link className="product-account" to="/workspace/settings">Account</Link> :
          <Link className="product-account" to={account}>Sign in</Link>)}
        <button ref={trigger} className="atlas-menu" type="button" aria-label="Navigation" aria-haspopup="dialog"
          aria-expanded={open} onClick={()=>setOpen(true)}><Menu size={22}/></button>
      </div>
      {open && <Dialog title="Navigation" trigger={trigger} closeIcon={<X size={18}/>} onClose={close}>
        {navigation()}
      </Dialog>}
    </div>
  </header>
}
