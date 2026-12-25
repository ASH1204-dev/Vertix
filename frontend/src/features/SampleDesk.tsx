import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, Upload, Layers } from 'lucide-react'
import { ArrowDownToLine as DownloadIcon, Check, Pencil, Save } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { useActionFeedback } from '../hooks/useActionFeedback'
import { Link } from 'react-router-dom'
import { demoMode } from '../services/workspace'
import { categories } from '../components/ArchiveTabs'
import { examples, invoiceKeys, invoiceValue, SamplePage } from './DeskSamples'
import './sampleDesk.css'
import { useExperience } from '../hooks/experience'
import { sampleDocuments } from '../fixtures/samples'
import { usePreferences } from '../hooks/Preferences'
import { validateInvoice } from '../services/validation'
import type { Fields } from '../services/contracts'
import { DocumentPreview } from './DocumentPreview'
import { useGlide, useTiming } from '../hooks/motion'
import { Swap, CopyIcon, notify } from '../components/Motion'
import { gsap } from './flip'
import { downloadJson } from './organizeText'

const stages = ['Upload', 'Extract', 'Download']
const symbols = [Upload, Layers, ArrowDownToLine]
function Stages({ stage, select }: { stage: number; select: (stage: number) => void }) {
  const track = useGlide(stage)
  const sakura = useExperience() === 'sakura'
  return <div ref={track} className="stages" role="group" aria-label="Example steps">
    {stages.map((label, index) => {
      const Icon = symbols[index]
      return <button key={label} type="button" aria-pressed={stage === index}
        onClick={() => select(index)}><span>{sakura && <Icon aria-hidden="true" size={21} />}{label}</span></button>
    })}
    <i aria-hidden="true" />
  </div>
}

type Props = { category:number; onExample:() => void; onUpload:() => void; uploadButton:ReactNode; busy:boolean; transferring:boolean; uploadError:ReactNode }

export function SampleDesk(props:Props) {
  // Keep the editable invoice independent of the currently displayed source.
  const [fields,setFields] = useState<Fields>(sampleDocuments[0].fields!)
  const [draft,setDraft] = useState<Fields>()
  return <Desk key={props.category} {...props} fields={fields} setFields={setFields}
    draft={props.category === 0 ? draft : undefined} setDraft={setDraft} />
}

function Desk({ category,onExample,onUpload,uploadButton,busy,transferring,uploadError,fields,setFields,draft,setDraft }: Props & {
  fields:Fields; setFields:(value:Fields) => void; draft?:Fields; setDraft:(value?:Fields) => void
}) {
  const [stage,setStage] = useState(1)
  const [hovered,setHovered] = useState<string>()
  const [focused,setFocused] = useState<string>()
  const highlight = hovered ?? focused
  const [feedback,setFeedback] = useState('')
  const action = useActionFeedback()
  const desk = useRef<HTMLDivElement>(null)
  const [destination,setDestination] = useState<string>()
  const { reduced, preferences } = usePreferences()
  const { duration, ease } = useTiming()
  const example = examples[category]
  const type = categories[category].label.toLowerCase()
  const invoice = category === 0
  const issues = draft ? validateInvoice(draft) : []
  const source = { kind:'sample' as const, id:'demo-' + type, name:example.name,
    status:'Ready' as const, added:'2026-06-30', reviews:[] }
  const filename = invoice ? 'vertix-example.json' : 'vertix-' + type + '-example.json'
  const output = { source:'synthetic_demo', type, fields:invoice ? fields : example.data }
  const rows = invoice ? example.rows.map((row,i) => {
    const key = invoiceKeys[i]
    return { ...row, value:invoiceValue(key,fields[key]), raw:fields[key] }
  }) : example.rows.map(row => ({ ...row, raw:row.value }))

  function select(next:number) {
    setHovered(undefined)
    setFocused(undefined)
    setFeedback('')
    action.clear()
    setStage(next)
  }
  useLayoutEffect(() => {
    if (reduced || desk.current?.closest('[data-constrained]')) return
    const nodes = desk.current!.querySelectorAll('.preview-media, .sample-caption')
    const tween = gsap.from(nodes, {
      y:preferences.motion === 'subtle' ? 3 : 8, opacity:0, duration, stagger:.026,
      ease, clearProps:'transform,opacity',
    })
    return () => { tween.revert() }
  }, [reduced,preferences.motion,duration,ease])
  useLayoutEffect(() => {
    if (reduced || desk.current?.closest('[data-constrained]')) return
    const nodes = desk.current!.querySelectorAll('.sample-content h3, .sample-field, .sample-step')
    const tween = gsap.from(nodes, {
      clipPath:'inset(0 0 100% 0)', duration, stagger:.024,
      ease, clearProps:'clipPath',
    })
    return () => { tween.revert() }
  }, [reduced,stage,duration,ease])
  useLayoutEffect(() => {
    if (!destination) return
    // Allow the expanded reader to close before focusing the matching field.
    const frame = requestAnimationFrame(() => {
      const row = desk.current?.querySelector<HTMLElement>('[data-row="' + destination + '"]')
      row?.querySelector<HTMLElement>('input,button')?.focus({preventScroll:true})
      row?.scrollIntoView({block:'nearest',behavior:reduced ? 'instant' : 'smooth'})
      setDestination(undefined)
    })
    return () => cancelAnimationFrame(frame)
  }, [destination,reduced])

  // Keep evidence visible inside a zoomed reader without scrolling the page on hover.
  useLayoutEffect(() => {
    if (!highlight) return
    const viewport = desk.current?.querySelector('.viewer-stage')
    const target = desk.current?.querySelector('[data-evidence="' + highlight + '"]')
    if (!viewport || !target) return
    const box = target.getBoundingClientRect()
    const bounds = viewport.getBoundingClientRect()
    if (box.left < bounds.left || box.right > bounds.right || box.top < bounds.top || box.bottom > bounds.bottom) {
      viewport.scrollBy({
        left:box.left - bounds.left + (box.width - bounds.width)/2,
        top:box.top - bounds.top + (box.height - bounds.height)/2,
        behavior:reduced ? 'instant' : 'smooth',
      })
    }
  }, [highlight,reduced])

  function trace(id:string) {
    const target = desk.current?.querySelector<HTMLElement>('[data-evidence="' + id + '"]')
    target?.focus({preventScroll:true})
    target?.scrollIntoView({block:'nearest',inline:'nearest',behavior:reduced ? 'instant' : 'smooth'})
    setHovered(undefined)
    setFocused(id)
  }
  async function copy(label:string,value:string) {
    action.clear()
    try {
      await navigator.clipboard.writeText(value)
      action.complete('copy:' + label)
      setFeedback(label + ' copied.'); notify('Value copied.')
    } catch { setFeedback('Select the value and copy it manually.') }
  }
  function save() {
    if (!draft || issues.length) return
    setFields(draft)
    setDraft(undefined)
    action.complete('save')
    setFeedback('Sample changes saved for this visit.'); notify('Sample edits saved for this visit.')
  }
  function download() {
    action.clear()
    try {
      downloadJson(filename,output)
      action.complete('download')
      setFeedback('Download started.')
    } catch { setFeedback('Could not prepare the download. Please try again.') }
  }
  return <>
    <Stages stage={stage} select={select} />
    <div ref={desk} className="sample-desk">
      <DocumentPreview document={source} samplePage={close =>
        <SamplePage example={example} active={stage === 1 ? highlight ?? (invoice ? 'total' : undefined) : undefined}
          reveal={id => { close(); select(1); setDestination(id) }} />} />
      <div className="panel information">
        <div className="sample-caption"><span className={'mark mark-' + category} data-destination aria-hidden="true" /> Synthetic {type}</div>
        <div className="sample-content">
          {stage === 0 && <>
            <h3>Document added</h3>
            <div className="sample-step">
              <strong>{example.name}</strong><p>{example.summary}</p>
              <p>This example uses prepared data. No AI request is made.</p>
              <button type="button" className="button button-primary" onClick={() => select(1)}>Extract information <ArrowRight size={16} /></button>
              {!transferring && <button type="button" className="text-link" disabled={busy} onClick={onUpload}>Upload your own document</button>}
            </div>
          </>}
          {stage === 1 && <>
            <div className="information-head">
              <h3>Extracted information</h3>
              {invoice && <button type="button" className="text-link" disabled={!!issues.length}
                onClick={draft ? save : () => { action.clear(); setDraft(fields); setFeedback('') }}>
                <StateIcon icon={draft ? Save : action.completed === 'save' ? Check : Pencil} size={15} />
                {draft ? 'Save' : 'Edit'}
              </button>}
            </div>
            <dl style={{gridTemplateRows:'repeat(' + rows.length + ', 1fr)'}}>
              {rows.map(({id,label,value,raw},i) => {
                const issue = issues.find(problem => problem.field === id)
                const amount = id !== 'invoiceId' && id !== 'vendor'
                return <div className="sample-field" key={id} data-row={id} data-active={highlight === id}
                  onPointerEnter={() => setHovered(id)} onPointerLeave={() => setHovered(undefined)}
                  onFocus={() => { setHovered(undefined); setFocused(id) }} onBlur={() => setFocused(undefined)}>
                  <dt>{draft ? label : <button type="button" aria-label={'Locate ' + label + ' in source'}
                    onClick={() => trace(id)}>{label}</button>}</dt>
                  <dd>{draft ? <input aria-label={label} value={draft[invoiceKeys[i]]}
                    inputMode={amount ? 'decimal' : 'text'} aria-invalid={!!issue}
                    aria-describedby={issue ? 'sample-' + id : undefined}
                    onChange={event => setDraft({ ...draft, [id]:event.target.value })} /> : value}</dd>
                  {draft ? issue && <dd className="field-error" id={'sample-' + id}>{issue.message}</dd>
                    : <dd><button type="button" aria-label={'Copy ' + label} onClick={() => { void copy(label,raw) }}><CopyIcon copied={action.completed === 'copy:' + label} /></button></dd>}
                </div>
              })}
            </dl>
            {draft ? <button type="button" className="text-link" onClick={() => setDraft(undefined)}>Cancel edits</button>
              : uploadButton}
          </>}
          {transferring && (stage !== 1 || draft) && uploadButton}
          {stage === 2 && <>
            <h3>{draft ? 'Review your edits' : 'Ready to download'}</h3>
            <div className="sample-step">
              {draft ? <><p>Finish editing the sample before downloading.</p>
                <button type="button" className="button" onClick={() => select(1)}>Return to edits</button></>
                : <><strong>{filename}</strong>
                  <pre tabIndex={0} data-lenis-prevent aria-label="JSON preview">{JSON.stringify(output,null,2)}</pre>
                  <button type="button" className="button button-primary" onClick={download}><StateIcon icon={action.completed === 'download' ? Check : DownloadIcon} size={16} /> Download example</button></>}
            </div>
          </>}
        </div>
        {uploadError || <p role="status" className="feedback"><Swap text={feedback}/></p>}
        <div className="desk-links">
          {invoice && <button type="button" className="text-link try-example" onClick={onExample}>Try an example <ArrowRight size={16} /></button>}
          {!demoMode && <Link className="text-link" to={'/workspace/transform?type=' + type}>Open {type} builder <ArrowRight size={16} /></Link>}
          {demoMode && !invoice && stage === 2 && <button type="button" className="text-link" disabled={busy} onClick={onUpload}>Upload your own document <ArrowRight size={16}/></button>}
        </div>
      </div>
    </div>
  </>
}
