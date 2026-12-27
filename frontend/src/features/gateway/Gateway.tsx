import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUpRight, FolderClosed } from 'lucide-react'
import { ExperiencePicker } from '../../components/ExperiencePicker'
import { useMedia } from '../../hooks/useMedia'
import { useAccount } from '../../services/account'
import Landscape from '../sakura/Landscape'
import { Wordmark } from './Wordmark'
import { Papers, Slides, Structure } from './Specimens'
import { useEntrance } from './useEntrance'
import './gateway.css'

const products = [
  { id:'story', path:'/presentations', title:'Presentation Studio', detail:'Turn a topic, notes or a PDF into slides and study guides.', preview:Slides },
  { id:'desk', path:'/workspace/new', title:'Document Extraction', detail:'Extract and verify fields against your original document.', preview:Papers },
] as const

export default function Gateway(){
  const {root,active,reduced}=useEntrance()
  const compact=useMedia('(max-width: 760px)')
  const {session}=useAccount()
  const navigate=useNavigate()
  const [target,setTarget]=useState('')
  const timer=useRef<number>(undefined)
  useEffect(()=>()=>window.clearTimeout(timer.current),[])
  function select(path:string,id:string) {
    window.clearTimeout(timer.current)
    setTarget(id)
    timer.current=window.setTimeout(()=>void navigate(path),360)
  }
  return <div className={'vx'+(active?' vx-arriving':'')} ref={root} data-target={target}>
    <div className="vx-stage">
      <button type="button" className="vx-skip" aria-label="Enter Vertix or skip intro">
        Scroll to enter <ArrowDown size={17} strokeWidth={1.65}/>
      </button>
      <main aria-label="Make sense of any document" className="vx-worlds">
        <div className="vx-mountain" aria-hidden="true">
          <div className="horizon"><Landscape compact={compact}/></div>
        </div>
        <div className="vx-ground" aria-hidden="true"><Structure/></div>
        <div className="vx-texture" aria-hidden="true"/>
        {products.map(({id,path,title,detail,preview:Preview}) =>
          <Link className={'vx-product vx-'+id} key={id} aria-label={title} aria-describedby={id+'-about'} to={path}
            onClick={e=>{
              if(reduced || e.button!==0 || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.defaultPrevented) return
              e.preventDefault()
              select(path,id)
            }}>
            <div className="vx-art"><Preview/><span className="vx-example">Illustrative sample</span></div>
            <div className="vx-caption">
              <h2>{title.split(' ')[0]} <span>{title.split(' ')[1]}</span></h2>
              <p id={id+'-about'}>{detail}</p>
            </div>
          </Link>
        )}
      </main>
      <header className="vx-header">
        <Link aria-label="Vertix home" to="/" className="vx-home"><Wordmark/></Link>
        <nav className="vx-nav" aria-label="Main">
          <Link to="/#example" className="vx-samples">How it works</Link>
          <Link to="/workspace" title="Saved work and document history"><FolderClosed size={17}/>Workspace</Link>
          {!session && <Link className="vx-login" to="/login">Sign in</Link>}
          <ExperiencePicker/>
        </nav>
      </header>
      <div className="vx-end">
        <h1>Make sense of any document.</h1>
        <Link to="/#example">Explore sample documents <ArrowUpRight size={15}/></Link>
      </div>
    </div>
  </div>
}
