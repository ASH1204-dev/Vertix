import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion'
import { ArrowUpRight, Download, FileText, Presentation, ScanText, Table2 } from 'lucide-react'
import { Masthead } from '../components/Masthead'
import { usePreferences } from '../hooks/Preferences'
import { useIntake } from '../hooks/Intake'
import { FileDrop } from '../components/FileDrop'
import { useIntakeActions } from '../components/IntakeActions'
import { lakes, report } from '../fixtures/atlas'
import { downloadJson } from '../features/organizeText'
import { SampleStrip } from '../features/SampleStrip'
import { notify } from '../hooks/notices'
import '../styles/home.css'

const views = [
  {label:'Source', icon:FileText},
  {label:'Data', icon:Table2},
  {label:'Slides', icon:Presentation},
]
function FieldReport() {
  const {reduced,preferences} = usePreferences()
  const [view, select] = useState(0)
  const target = useMotionValue(0)
  const lean = useSpring(target,{stiffness:180,damping:23})
  const [rows, change] = useState(lakes)
  const invalid = rows.some(row=>!Number.isFinite(row.depth)||row.depth<0||row.depth>999)
  const dataButton = useRef<HTMLButtonElement>(null)
  return <section aria-label="Interactive synthetic report" className="atlas-example">
    <div className="atlas-stage" onPointerMove={event=>{
      if (event.pointerType !== 'mouse' || reduced || view) return
      const box = event.currentTarget.getBoundingClientRect()
      target.set(((event.clientX-box.left)/box.width-.5)*(preferences.motion==='subtle'?4:12))
    }} onPointerLeave={()=>target.set(0)}>
      <AnimatePresence initial={false}>
        <motion.div key={view} className="atlas-frame" initial={reduced?false:{opacity:0,y:10,scale:.98}}
          animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,scale:reduced?1:.97,pointerEvents:'none'}}
          transition={{duration:reduced?0:.21,ease:[.2,.7,.25,1]}}>
          {!view ? <motion.button type="button" className="atlas-fold" style={{rotateY:reduced?0:lean}}
            initial={reduced?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.32,ease:'easeOut'}}
            onClick={()=>{target.set(0);select(1);dataButton.current?.focus({preventScroll:true})}}
            aria-label="Inspect data from the synthetic Alpine lakes report. Pine Lake 18 metres, Mirror Lake 32 metres, Cedar Lake 24 metres.">
            {lakes.map(({name,depth},i)=><span key={name} className="atlas-leaf">
              {!i && <span className="atlas-cover"><span>Field report</span><b>Alpine<br/>lakes</b></span>}
              <span className="atlas-stat"><span>{name}</span><b>{depth} m</b></span>
            </span>)}
          </motion.button> : view===1 ? <div className="atlas-data">
            <strong>Lake depths</strong>
            <p aria-live="polite">{invalid?'Enter a depth from 0 to 999 metres.':'Check the values or edit them for JSON export.'}</p>
            {rows.map(({name,depth},i)=><label key={name}>{name}
              <span><input type="number" min={0} max={999} step="any" aria-invalid={!Number.isFinite(depth)||depth<0||depth>999} aria-label={name+' depth in metres'} value={Number.isNaN(depth)?'':depth}
                onChange={event=>change(rows.map((row,j)=>i===j?{name,depth:event.target.valueAsNumber}:row))}/> m</span>
            </label>)}
            <button type="button" className="text-link" disabled={invalid} onClick={()=>{
              try {
                downloadJson('alpine-lakes.json',{source:'synthetic_demo',...report,lakes:rows})
                notify('JSON download started.')
              } catch { notify('Could not prepare the download.',true) }
            }}><Download size={16}/>Download sample JSON</button>
          </div> : <div className="atlas-slide">
            <div><small>North Basin</small><strong>Alpine lakes</strong>
              <p>Summer depth survey</p>
              <Link to="/presentations?sample=alpine">Edit sample deck <ArrowUpRight size={16}/></Link></div>
            <img src="/alpine.jpg" alt="Illustrated alpine valley"/>
          </div>}
        </motion.div>
      </AnimatePresence>
    </div>
    <div className="atlas-switch" role="group" aria-label="Example views">
      {views.map(({label,icon:Icon},i)=><button type="button" ref={i===1?dataButton:undefined} key={label} aria-pressed={view===i}
        onClick={()=>{target.set(0);select(i)}}>
        {view===i&&<motion.span layoutId={reduced?undefined:'report-view'} transition={{type:'spring',stiffness:500,damping:40}}/>}
        <Icon size={16}/>{label}
      </button>)}
    </div>
    <small>Synthetic example</small>
  </section>
}

export default function Home() {
  const navigate = useNavigate()
  const { setSource } = useIntake()
  const intake = useIntakeActions(source=>{ setSource(source); void navigate('/workspace/new') })
  return <>
    <a href="#start" className="skip-link" onClick={event=>{event.preventDefault();document.getElementById('start')?.focus()}}>Skip to content</a>
    <Masthead/>
    <main id="start" tabIndex={-1} className="atlas-width atlas-home">
      <div className="atlas-intro">
        <div className="atlas-copy">
          <h1>From source<br/>to <em>story.</em></h1>
          <p>Extract data you can check against the original, or turn notes and PDFs into editable slides.</p>
          <div className="atlas-cta">
            <Link className="button button-primary" to="/workspace/new"><ScanText size={20}/>Extract data</Link>
            <Link className="button" to="/presentations"><Presentation size={20}/>Create slides</Link>
          </div>
          {intake.message}
        </div>
        <FieldReport/>
      </div>
      <SampleStrip/>
    </main>
    <FileDrop onFiles={intake.drop}/>
    {intake.picker}
  </>
}
