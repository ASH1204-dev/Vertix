import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, Copy, Pencil, Check, Upload, Layers } from 'lucide-react'
import { useExperience } from '../hooks/experience'
import { fieldLabels, sampleDocuments } from '../fixtures/samples'
import { usePreferences } from '../hooks/Preferences'
import { validateInvoice } from '../services/validation'
import type { FieldName, Fields } from '../services/contracts'
import { DocumentPreview } from './DocumentPreview'
import { gsap } from './flip'
import { downloadJson } from './organizeText'

const example = sampleDocuments[0]
const defaults = example.fields!
const keys = Object.keys(fieldLabels) as FieldName[]
const stages = ['Upload', 'Extract', 'Download']
const symbols = [Upload, Layers, ArrowDownToLine]
const money = new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' })

function Stages({ stage, select }: { stage: number; select: (stage: number) => void }) {
  const track = useRef<HTMLDivElement>(null)
  const sakura = useExperience() === 'sakura'
  const { reduced, preferences } = usePreferences()
  const edges = useRef({ left: 0, right: 0 })
  useLayoutEffect(() => {
    const group = track.current!
    const line = group.querySelector('i')!
    const current = edges.current
    const motion = !reduced && preferences.motion !== 'subtle'
    function measure(animate: boolean) {
      const box = group.querySelectorAll('span')[stage].getBoundingClientRect()
      const left = box.left - group.getBoundingClientRect().left - 2
      const right = left + box.width + 4
      const maxWidth = Math.max(current.right - current.left, box.width + 4) + 18
      const forward = left > current.left
      const paint = () => {
        const width = Math.max(1, Math.min(maxWidth, current.right - current.left))
        line.style.transform = 'translateX(' + current.left + 'px) scaleX(' + width + ')'
      }
      gsap.killTweensOf(current)
      if (!animate || !motion || current.right === 0) {
        Object.assign(current, { left, right })
        paint()
        return
      }
      const timing = { duration:.29, ease:'power3.out', onUpdate:paint }
      gsap.to(current, { left, delay: forward ? .035 : 0, ...timing })
      gsap.to(current, { right, delay: forward ? 0 : .035, ...timing })
    }
    measure(true)
    let initial = true
    const observer = new ResizeObserver(() => {
      if (!initial) measure(false)
      initial = false
    })
    observer.observe(group)
    group.querySelectorAll('span').forEach(label => observer.observe(label))
    return () => { observer.disconnect(); gsap.killTweensOf(current) }
  }, [stage, reduced, preferences.motion, sakura])

  return <div ref={track} className="stages" role="group" aria-label="Example steps">
    {stages.map((label, index) => {
      const Icon = symbols[index]
      return <button key={label} type="button" aria-pressed={stage === index}
        onClick={() => select(index)}><span>{sakura && <Icon aria-hidden="true" size={21} />}{label}</span></button>
    })}
    <i aria-hidden="true" />
  </div>
}

type Props = { stage: number; setStage: (stage: number) => void; onExample: () => void }

export function SampleDesk({ stage, setStage, onExample }: Props) {
  const [fields, setFields] = useState<Fields>(defaults)
  const [draft, setDraft] = useState<Fields>()
  const issues = draft ? validateInvoice(draft) : []
  const [highlight, setHighlight] = useState<FieldName>()
  const [feedback, setFeedback] = useState('')
  const { reduced } = usePreferences()
  const content = useRef<HTMLDivElement>(null)

  function select(next: number) {
    setHighlight(undefined)
    setFeedback('')
    setStage(next)
  }
  useLayoutEffect(() => {
    if (reduced || !content.current) return
    const tween = gsap.from(content.current.querySelectorAll('h3, .sample-field, p'), {
      y: 6, clipPath:'inset(0 0 100% 0)', duration:.32, stagger:.035, ease:'power2.out', clearProps:'transform,clipPath',
    })
    return () => { tween.revert() }
  }, [stage, reduced])
  async function copy(key: FieldName) {
    try {
      await navigator.clipboard.writeText(fields[key])
      setFeedback(fieldLabels[key] + ' copied.')
    } catch { setFeedback('Select the value and copy it manually.') }
  }
  function save() {
    if (!draft || issues.length) return
    setFields(draft)
    setDraft(undefined)
    setFeedback('Sample changes saved for this visit.')
  }
  function download() {
    try {
      downloadJson('vertix-example.json', { source: 'synthetic_demo', fields })
      setFeedback('Download started.')
    } catch { setFeedback('Could not prepare the download. Please try again.') }
  }
  return <>
    <Stages stage={stage} select={select} />
    <div className="sample-desk">
      <DocumentPreview document={example} highlight={stage === 1 ? highlight ?? 'total' : false} />
      <div className="panel information">
        <div className="sample-caption"><span className="mark mark-0" data-destination aria-hidden="true" /> Sample invoice</div>
        <div ref={content} className="sample-content">
          {stage === 0 && <>
            <h3>Document added</h3>
            <p>Explore a synthetic invoice from Northline Materials and see how its details are organized.</p>
            <button type="button" className="button button-primary" onClick={() => select(1)}>Extract information <ArrowRight size={16} /></button>
          </>}
          {stage === 1 && <>
            <div className="information-head">
              <h3>Extracted information</h3>
              {draft
                ? <button type="button" className="text-link" onClick={save} disabled={!!issues.length}><Check size={15} />Save</button>
                : <button type="button" className="text-link" onClick={() => { setDraft(fields); setFeedback('') }}><Pencil size={15} />Edit</button>}
            </div>
            <dl>
              {keys.map(key => {
                const issue = issues.find(problem => problem.field === key)
                const amount = key !== 'invoiceId' && key !== 'vendor'
                return <div className="sample-field" key={key} onPointerEnter={() => setHighlight(key)}
                  onPointerLeave={() => setHighlight(undefined)} onFocus={() => setHighlight(key)} onBlur={() => setHighlight(undefined)}>
                  <dt>{fieldLabels[key]}</dt>
                  <dd>{draft ? <input aria-label={fieldLabels[key]} value={draft[key]}
                    inputMode={amount ? 'decimal' : 'text'} aria-invalid={!!issue}
                    aria-describedby={issue ? 'sample-' + key : undefined}
                    onChange={event => setDraft({ ...draft, [key]:event.target.value })} />
                    : amount ? money.format(Number(fields[key])) : fields[key]}</dd>
                  {draft ? issue && <dd className="field-error" id={'sample-' + key}>{issue.message}</dd>
                    : <dd><button type="button" aria-label={'Copy ' + fieldLabels[key]} onClick={() => { void copy(key) }}><Copy size={15} /></button></dd>}
                </div>
              })}
            </dl>
            {draft ? <button type="button" className="text-link" onClick={() => setDraft(undefined)}>Cancel edits</button>
              : <button type="button" className="button button-primary" onClick={download}><ArrowDownToLine size={16} />Download JSON</button>}
          </>}
          {stage === 2 && <>
            <h3>Ready to download</h3>
            <p>{draft ? 'Finish editing the sample before downloading.' : 'Save the five fields from this sample invoice as a JSON file.'}</p>
            {draft ? <button type="button" className="button" onClick={() => select(1)}>Return to edits</button>
              : <button type="button" className="button button-primary" onClick={download}><ArrowDownToLine size={16} /> Download example</button>}
          </>}
        </div>
        <p role="status" className="feedback">{feedback}</p>
        <button type="button" className="text-link try-example" onClick={onExample}>Try an example <ArrowRight size={16} /></button>
      </div>
    </div>
  </>
}
