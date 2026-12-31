import { Press } from '../flagship/Press'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { SampleStrip } from './SampleStrip'
import { Link, useSearchParams } from 'react-router-dom'
import { motion, LayoutGroup } from 'framer-motion'
import { ArrowLeft, ArrowRight, ChartColumn, Check, Download, FileSignature, FileText, Landmark, Receipt, Undo2 } from 'lucide-react'
import { usePreferences } from '../hooks/Preferences'
import { CopyIcon, notify } from '../components/Motion'
import { useActionFeedback } from '../hooks/useActionFeedback'
import { demoMode, onlineMode } from '../services/workspace'
import type { Document, Fields } from '../services/contracts'
import { sampleDocuments } from '../fixtures/samples'
import { validateInvoice } from '../services/validation'
import { DocumentPreview } from './DocumentPreview'
import { examples, SamplePage } from './DeskSamples'
import { downloadJson } from './organizeText'
import './sampleDesk.css'
import './sourceDesk.css'

const samples = [
  { index:4, name:'Report', icon:ChartColumn },
  { index:2, name:'Contract', icon:FileSignature },
  { index:1, name:'Receipt', icon:Receipt },
  { index:3, name:'Statement', icon:Landmark },
  { index:0, name:'Invoice', icon:FileText },
]
const glide = { type:'spring', stiffness:420, damping:36 } as const
const sampleRows = samples.map(({index}) => index === 0 ? { ...sampleDocuments[0].original! } :
  Object.fromEntries(examples[index].rows.map(({id,value}) => [id,value])))

export function SourceDesk({ actions, message, documents, open, busy }: {
  actions:ReactNode; message:ReactNode; documents:Document[]; open:(doc:Document)=>void; busy:boolean
}) {
  const { reduced } = usePreferences()
  const [params,setParams] = useSearchParams()
  const deepLink = samples.findIndex(item => item.name.toLowerCase() === params.get('sample'))
  const [chosen, choose] = useState(Math.max(0, deepLink))
  const [reading, read] = useState(deepLink >= 0)
  const [values, setValues] = useState<Record<string,string>[]>(sampleRows)
  const recent = documents.filter(item => item.kind === 'local').slice(0,3)
  const sample = samples[chosen]
  const home = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const focusFrame = useRef(0)
  useEffect(()=>()=>cancelAnimationFrame(focusFrame.current),[])

  function switchView(next:boolean) {
    if (!next && params.has('sample')) setParams({}, {replace:true})
    read(next)
    cancelAnimationFrame(focusFrame.current)
    focusFrame.current = requestAnimationFrame(() => {
      const target = next ? back.current : home.current?.querySelector<HTMLButtonElement>('[aria-label="'+sample.name+'"]')
      target?.focus({preventScroll:true})
      if (next) window.scrollTo({ top:0, behavior:'instant' })
      else target?.scrollIntoView({block:'nearest'})
    })
  }
  function menu() {
    return <LayoutGroup><nav className="proof-list" aria-label="Synthetic samples">
      {samples.map(({name,icon:Icon},i) =>
        <button key={name} type="button" aria-pressed={chosen === i}
          disabled={busy} onClick={() => choose(i)}>
          {i === chosen && <motion.span className="proof-index" layoutId={reduced ? undefined : 'current-proof'} transition={glide}/>}
          <Icon size={19} strokeWidth={1.6}/>{name}
        </button>)}
    </nav></LayoutGroup>
  }

  if (reading) return <section className="proof-review">
    <div className="proof-tools">
      <button type="button" className="text-link" ref={back} onClick={() => switchView(false)}><ArrowLeft size={16}/> All sources</button>
      {menu()}
    </div>
    <SampleReview key={chosen} sample={sample} values={values[chosen]} reset={() => setValues(values.map((v,i) => i === chosen ? sampleRows[i] : v))}
      change={(key,value) => setValues(values.map((v,i) => i === chosen ? {...v,[key]:value} : v))}/>
  </section>

  return <>
    <Press busy={busy}>{actions}{message}</Press>
    <div ref={home} className="atlas-intake" id="desk-examples">
      <div className="intake-foot">
        <span>{demoMode?'Preview only for your files. Try a sample for extracted fields.':onlineMode?'Saved online · Use non-sensitive files only.':'Your files are saved on this computer.'}</span>
        <Link to="/workspace/documents" className="text-link">Browse files <ArrowRight size={15}/></Link>
      </div>
      <SampleStrip choose={index=>{choose(index);switchView(true)}} disabled={busy}/>
    </div>
    {recent.length > 0 && <section className="source-recent">
      <div className="proof-heading"><h2>Recent files</h2><Link className="text-link" to="/workspace/documents">View all</Link></div>
      {recent.map(doc => <button type="button" key={doc.id} disabled={busy} onClick={() => open(doc)}>
        <FileText size={17}/><strong>{doc.name}</strong><span>{doc.status}</span>
        <time dateTime={doc.added}>{new Date(doc.added).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time>
      </button>)}
    </section>}
  </>
}

function SampleReview({ sample,values,change,reset }: {
  sample:typeof samples[number]; values:Record<string,string>; change:(key:string,value:string)=>void; reset:()=>void
}) {
  const { reduced } = usePreferences()
  const [hover,setHover] = useState<string>()
  const [focus,setFocus] = useState<string>()
  const active = hover ?? focus
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const revealFrame = useRef(0)
  useEffect(()=>()=>cancelAnimationFrame(revealFrame.current),[])
  const feedback = useActionFeedback()
  const example = examples[sample.index]
  const type = sample.name.toLowerCase()
  const source:Document = { kind:'sample', id:'demo-' + type, name:example.name, status:'Ready', added:'2026-06-30', reviews:[] }
  const issues = sample.index === 0 ? validateInvoice(values as Fields) : []
  const original = sampleRows[samples.indexOf(sample)]
  function reveal(id:string) {
    const input = inputs.current.get(id)
    input?.focus({preventScroll:true})
    input?.scrollIntoView({block:'nearest',behavior:reduced ? 'instant' : 'smooth'})
  }
  const edits = example.rows.filter(row => values[row.id] !== original[row.id]).length
  return <div className="workspace-columns proof-pair">
    <DocumentPreview document={source} samplePage={close => <SamplePage example={example} active={active}
      reveal={id => {
        close()
        cancelAnimationFrame(revealFrame.current)
        revealFrame.current = requestAnimationFrame(() => reveal(id))
      }}/>}/>
    <motion.section className="proof-details" initial={reduced ? false : {y:8,opacity:.4}} animate={{y:0,opacity:1}} transition={glide}>
      <span className="proof-label" role="status">Synthetic {type}</span>
      <h1>Extracted details</h1>
      <p>Select a value to locate it on the page. Edits stay in this sample.</p>
      <div className="proof-values">
        {example.rows.map(({id,label}) => {
          const issue = issues.find(item => item.field === id)
          return <div key={id} data-changed={values[id] !== original[id]} onPointerEnter={() => setHover(id)} onPointerLeave={() => setHover(undefined)}>
            <label><span>{label}</span>
              <input maxLength={240} value={values[id]} ref={node => { if (node) inputs.current.set(id,node); else inputs.current.delete(id) }}
                onChange={event => change(id,event.target.value)} onFocus={() => { setFocus(id); setHover(undefined) }} onBlur={() => setFocus(undefined)}
                aria-invalid={!!issue} aria-describedby={issue ? 'proof-error-'+id : undefined}/>
            </label>
            <button className="icon-button" type="button" aria-label={'Copy '+label} onClick={async () => {
              try { await navigator.clipboard.writeText(values[id]); feedback.complete(id); notify('Value copied.') }
              catch { notify('Clipboard unavailable. Select the text to copy it.',true) }
            }}><CopyIcon copied={feedback.completed === id}/></button>
            {issue && <small id={'proof-error-'+id}>{issue.message}</small>}
            {values[id] !== original[id] && <button type="button" className="restore-field" aria-label={'Restore original '+label}
              onClick={()=>{change(id,original[id]);inputs.current.get(id)?.focus()}}>
              <Undo2 size={14}/> Restore {original[id] || 'empty value'}
            </button>}
          </div>
        })}
      </div>
      <div className="actions">
        <button type="button" className="button button-primary" disabled={!!issues.length} onClick={() => {
          try {
            downloadJson('vertix-'+type+'-example.json',{source:'synthetic_demo',type,fields:values,original:example.data})
            feedback.complete('export')
          } catch { notify('Could not prepare the download.',true) }
        }}>{feedback.completed === 'export' ? <Check size={16}/> : <Download size={16}/>} Export JSON</button>
        {!!edits && <span className="edit-count" role="status">{edits} edited</span>}
        {!!edits && <button type="button" className="text-link" onClick={reset}><Undo2 size={15}/> Reset edits</button>}
      </div>
      {!demoMode && <Link className="text-link" to={'/workspace/transform?type='+type}>Open {type} builder <ArrowRight size={15}/></Link>}
    </motion.section>
  </div>
}
