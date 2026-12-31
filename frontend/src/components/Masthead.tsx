import type { ReactNode } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { Menu, X, PanelsTopLeft, ScanText, Presentation, LayoutGrid } from 'lucide-react'
import { useRef, useState } from 'react'
import { Brand } from './Brand'
import { LightSwitch } from './LightSwitch'
import { Dialog } from './Dialog'

const destinations = [
  { path:'/', caption:'Home', icon:PanelsTopLeft },
  { path:'/workspace/new', caption:'Document Extraction', icon:ScanText },
  { path:'/presentations', caption:'Presentation Studio', icon:Presentation },
]
export function Masthead({children}:{children?:ReactNode}) {
  const {pathname}=useLocation()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function navigation() {
    return <nav className="atlas-nav" aria-label="Main">
      {destinations.map(({path,caption,icon:Icon}) => <NavLink key={path} end to={path} onClick={()=>setOpen(false)}>
        <Icon size={17}/>{caption}
      </NavLink>)}
    </nav>
  }
  return <header className="atlas-head">
    <div className="atlas-width">
      {pathname==='/atlas'?<Link to="/" aria-label="Vertix home"><Brand/></Link>:<span aria-hidden="true" className="mark-reserve"/>}
      {navigation()}
      <div className="atlas-controls">
        <LightSwitch/>
        {children}
        <Link className="atlas-library" to="/workspace"><LayoutGrid size={16}/>Workspace</Link>
        <button ref={trigger} className="atlas-menu" type="button" aria-label="Navigation" aria-haspopup="dialog"
          aria-expanded={open} onClick={()=>setOpen(true)}><Menu size={22}/></button>
      </div>
      {open && <Dialog title="Navigation" trigger={trigger} closeIcon={<X size={18}/>} onClose={()=>setOpen(false)}>
        {navigation()}
      </Dialog>}
    </div>
  </header>
}
