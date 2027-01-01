import { guestMode } from '../services/guest'
import { downloadJson } from './organizeText'
import { ReadingDesk } from '../flagship/ReadingDesk'
import { FileDrop } from '../components/FileDrop'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, FileText, Search, Trash2, Upload } from 'lucide-react'
import { DocumentPreview } from './DocumentPreview'
import { Check as DownloadCheck, Download } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { useActionFeedback } from '../hooks/useActionFeedback'
import { CopyIcon, HoldConfirm, Swap, notify } from '../components/Motion'
import { Dialog } from '../components/Dialog'
import { fieldLabels } from '../fixtures/samples'
import type { Document, FieldName, Fields, Review, ReviewDecision } from '../services/contracts'
import { demoMode, errorMessage, liveFiles, onlineMode } from '../services/workspace'
import { ProcessingAction, ReportActions, ReportDetails, ReportFeedback, useReport } from './LiveResults'
import type { PipelineRun } from './Pipeline'
import { supportedFiles, validateInvoice, validateReviewedAmounts } from '../services/validation'

export function Panel({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2>{actions}</div><div className="panel-body">{children}</div></section>
}

export function StatusPill({ children }: { children: ReactNode }) {
  return <span className="status-pill"><i />{children}</span>
}

type DocumentsProps = { documents: Document[]; selected?: Document; select: (id: string) => void; upload: (files: File[]) => Promise<string[]>; remove: (id: string) => Promise<void> }

export function Documents({ documents, selected, select, upload, remove }: DocumentsProps) {
  const picker = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('recent')
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const [removal, setRemoval] = useState<Document>()
  const visible = documents.filter((doc) => doc.name.toLowerCase().includes(query.toLowerCase()) && (filter === 'all' || doc.kind === filter))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : b.added.localeCompare(a.added))

  async function add(files: File[]) {
    if (busy || !files.length) return
    setBusy(true)
    try {
      const errors = await upload(files)
      setErrors(errors)
      if (errors.length) notify('Check the rejected files.',true)
      else notify(demoMode ? 'Preview ready.' : files.length === 1 ? 'Document uploaded.' : 'Documents uploaded.')
    } finally { setBusy(false) }
  }

  return <>
    <FileDrop onFiles={files => { void add(files) }} />
    <div className="drop-zone">
      <Upload size={24} />
      <div><h2>Drop documents here</h2><p>{demoMode ? 'PDF and common image formats · 25 MB per file · Local preview' : onlineMode ?
        'PDF, PNG, JPEG or UTF-8 text · Non-sensitive files only' : 'PDF, PNG, JPEG or UTF-8 text · Saved on this computer'}</p></div>
      <input ref={picker} data-testid="file-picker" type="file" hidden accept={demoMode ? supportedFiles : liveFiles} multiple onChange={(event) => { void add(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = '' }} />
      <button className="button button-primary" type="button" disabled={busy} onClick={() => picker.current?.click()}>{busy ? 'Checking files…' : 'Choose files'}</button>
    </div>
    {errors.length > 0 && <ul className="issues" role="alert">{errors.map((error, i) => <li key={i}>{error}</li>)}</ul>}
    <div className="workspace-columns">
      <Panel title="Document library" actions={<span className="count-pop small muted" key={visible.length} aria-label="Visible documents">{visible.length}</span>}>
        <div className="table-controls">
          <label className="field-icon"><Search size={15} /><input type="search" aria-label="Search documents" placeholder="Search documents" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <select value={filter} aria-label="Filter documents" onChange={(event) => setFilter(event.target.value)}><option value="all">All types</option><option value="sample">Synthetic samples</option><option value="local">{onlineMode ? 'Online files' : 'Local files'}</option></select>
          <select value={sort} aria-label="Sort documents" onChange={(event) => setSort(event.target.value)}><option value="recent">Newest</option><option value="name">Name</option></select>
        </div>
        {visible.length ? <ul className="document-list">{visible.map((doc) => <li key={doc.id}>
          <button type="button" className="document-row" aria-pressed={doc.id === selected?.id} onClick={() => select(doc.id)}>
            <FileText size={19} /><span><strong>{doc.name}</strong><small>{doc.kind === 'sample' ? 'Synthetic sample' : onlineMode ? 'Online file' : 'Local file'} · {doc.status}</small></span>
          </button>
          <button type="button" className="icon-button remove-document" onClick={() => { setRemoveError(''); setRemoval(doc) }} aria-label={'Remove ' + doc.name}><Trash2 size={15} /></button>
        </li>)}</ul> : <p className="empty-state">No documents match this view.</p>}
        {selected && <div className="document-detail">
          <strong>{selected.name}</strong><p>{selected.kind === 'sample' ? 'Synthetic invoice · 1 page' : selected.bytes !== undefined
          ? (selected.bytes / 1024).toFixed(1) + (onlineMode ? ' KB · Private online storage' : ' KB · Stored on this computer')
          : (selected.file ? (selected.file.size / 1024).toFixed(1) + ' KB · Browser memory' : 'Local document')}</p>
          <div className="actions"><Link className="text-link" to="/workspace/extraction">Open document details</Link>
          {!demoMode && selected.kind === 'local' && <Link className="text-link" to="/workspace/transform">Transform document</Link>}</div>
        </div>}
      </Panel>
      {selected ? <DocumentPreview key={selected.id} document={selected} /> : <Panel title="Source preview"><p className="empty-state">Choose a document to preview it.</p></Panel>}
    </div>
    {removal && <Dialog title="Remove document?" busy={removing} onClose={() => setRemoval(undefined)}>
      <p className="muted">{removal.name} will be removed {demoMode || removal.kind === 'sample' ? 'from this session.' :
        onlineMode ? 'from your private workspace along with its extraction and reviews.' : 'from this computer along with its extraction and reviews.'}</p>
      {removeError && <p role="alert">{removeError}</p>}
      <div className="actions">
        <button type="button" className="button" disabled={removing} onClick={() => setRemoval(undefined)}>Cancel</button>
        <HoldConfirm busy={removing} confirm={async () => {
          setRemoving(true)
          setRemoveError('')
          try {
            await remove(removal.id)
            setRemoval(undefined)
            notify('Document removed.')
          } catch (error) { setRemoveError(errorMessage(error, 'Could not remove the document.')) }
          finally { setRemoving(false) }
        }}>remove document</HoldConfirm>
      </div>
    </Dialog>}
  </>
}

export function DocumentSelect({ documents, selected, select, samplesOnly = false }: { documents: Document[]; selected?: Document; select: (id: string) => void; samplesOnly?: boolean }) {
  const choices = samplesOnly ? documents.filter((doc) => doc.kind === 'sample') : documents
  return <label className="stack-field">Document<select aria-label="Document" value={selected?.id ?? ''} onChange={(event) => select(event.target.value)}>
    <option value="" disabled>Select a document</option>
    {choices.map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
  </select></label>
}

export function Extraction({ document, edit, run, start, save, select }: { save?:(review:Review)=>Promise<void>; select?:()=>void; document: Document; edit: (fields: Fields) => void; run: PipelineRun; start: () => void }) {
  const [tab, setTab] = useState<'fields' | 'json'>('fields')
  const [message, setMessage] = useState('')
  const action = useActionFeedback()
  const [hover, setHover] = useState<FieldName>()
  const [focus, setFocus] = useState<FieldName>()
  const highlight = hover ?? focus
  const fields = document.fields
  const live = !demoMode && document.kind === 'local'
  const { report, error, retry } = useReport(document)
  const general = report?.kind === 'general'
  const running = run.status === 'running' && run.documentId === document.id
  const reference = highlight && report?.evidence[highlight === 'invoiceId' ? 'number' : highlight === 'vendor' ? 'merchant' : highlight]
  const fileType = document.text !== undefined || document.mimeType === 'text/plain' ? 'Text' : document.name.split('.').at(-1)?.toUpperCase()
  const title = !save ? 'Extracted details' : report ? 'Review your results' : fields ? 'Opening results' :
    running ? 'Reading document' : run.status === 'error' && run.documentId === document.id ? 'Extraction stopped' : 'Ready to extract'
  const issues = fields && report && !general ? validateReviewedAmounts(fields,report) : []
  const labels = report?.kind === 'receipt' ? { ...fieldLabels, invoiceId:'Receipt ID', vendor:'Merchant' } : fieldLabels
  const output = { source: live ? onlineMode ? 'online_extraction' : 'local_extraction' : 'synthetic_demo', document:document.name, fields }
  const json = JSON.stringify(output, null, 2)
  const fieldKeys = Object.keys(fieldLabels) as FieldName[]

  function exportJson() {
    action.clear()
    try {
      downloadJson(document.name.replace(/\.[^.]+$/, '') + '.json', output)
      action.complete('download')
      setMessage('Download started.')
    } catch { setMessage('Could not prepare the download. Please try again.') }
  }

  async function copy(label: string, value: string) {
    action.clear()
    try {
      await navigator.clipboard.writeText(value)
      action.complete('copy:' + label)
      setMessage(label + ' copied.'); notify('Value copied.')
    } catch { setMessage('Clipboard unavailable. Select the value to copy it manually.') }
  }

  return <ReadingDesk source={<DocumentPreview key={document.id} document={document} highlight={highlight ?? true}
    quote={reference?.quote} evidencePage={reference?.page} />}>
    <Panel title={title} actions={<StatusPill>{live ? guestMode() ? 'Temporary guest copy' : fields ? document.status : onlineMode ? 'Online file' : 'Local file' : fields ? 'Synthetic demo' : 'Source preview'}</StatusPill>}>
      {save && !fields && <>
        <div className="proof-stage">
          <div className="proof-info">{fileType}{document.bytes !== undefined && ' · '+(document.bytes/1024).toFixed(1)+' KB'}</div>
          <p className="source-instructions">{onlineMode ? 'Use non-sensitive files only. Groq will process this document.' : 'Read this file on your computer and check the results beside the original.'}</p>
          <ProcessingAction document={document} run={run} start={start}/>
        </div>
        <div className="proof-tasks">
          <h3>Need a new document?</h3>
          <p className="muted">Use this source to draft an invoice, receipt, contract, statement or report.</p>
          <Link className="text-link" onClick={select} to="/workspace/transform">Transform document</Link>
        </div>
      </>}
      {live && fields && !report && <ReportFeedback error={error} retry={retry} />}
      {live && report && general && <><ReportDetails report={report} /><ReportActions document={document} report={report} /></>}
      {fields && (!live || (report && !general)) ? <>
        <div className="segmented"><button type="button" onClick={() => setTab('fields')} aria-pressed={tab === 'fields'}>Fields</button><button type="button" onClick={() => setTab('json')} aria-pressed={tab === 'json'}>JSON</button></div>
        {tab === 'fields' ? <div className="field-list proof-live">{fieldKeys.map(field =>
          <div key={field} className="editable-value" onPointerEnter={() => setHover(field)}
            onPointerLeave={() => setHover(undefined)} onFocus={() => { setFocus(field); setHover(undefined) }} onBlur={() => setFocus(undefined)}>
            <label className="stack-field">
              <span>{labels[field]} {!fields[field].trim() && <small className="warning">Missing</small>}</span>
              <input aria-invalid={issues.some(item => item.field === field)} aria-describedby={issues.some(item => item.field === field) ? 'invalid-'+field : undefined} maxLength={240} value={fields[field]} onChange={event => edit({ ...fields, [field]: event.target.value })} />
            </label>
            <button className="icon-button" type="button" disabled={!fields[field]} aria-label={'Copy ' + labels[field]}
              onClick={() => { void copy(labels[field], fields[field]) }}><CopyIcon copied={action.completed === 'copy:' + labels[field]}/></button>
            {issues.filter(item => item.field === field).map(item => <small key={item.field} id={'invalid-'+field}>{item.message}</small>)}
          </div>)}</div> : <pre className="workspace-code">{json}</pre>}
        {report ? <>
          {tab === 'fields' && <div className="proof-quote" aria-live="polite">{reference ? <>Page {reference.page} · {reference.quote}</> : highlight ? 'No source quote for this field.' : 'Select a field to inspect the source quote.'}</div>}
          {save && <ReviewDecision currentValues={fields} invalid={!!issues.length} save={save} />}
          <details><summary>Full extraction report</summary><ReportDetails report={report} /></details>
          <p className="muted small">Edits stay in this session until you accept or reject them. JSON below includes your current edits.</p>
        </> : <p className="muted small">Highlighted amounts show sample evidence from the original invoice.</p>}
        <div className="actions">
          <button type="button" className="button" onClick={() => { void copy('JSON', json) }}><CopyIcon copied={action.completed === 'copy:JSON'} /> Copy JSON</button>
          <button type="button" className="button" onClick={exportJson}><StateIcon icon={action.completed === 'download' ? DownloadCheck : Download} size={15} /> Export JSON</button>
          {!guestMode() && <Link className="text-link" onClick={select} to="/workspace/review">{save ? 'Review history' : 'Review fields'}</Link>}
        </div>
        {message && <p className="small muted" role="status"><Swap text={message}/></p>}
        {report && <details open={!save}><summary>{guestMode()?'Guest report exports':'Saved report exports'}</summary><ReportActions document={document} report={report}/></details>}
      </> : !live && <p className="empty-state">Automatic extraction for personal files is still in development. You can preview this file or open an example.</p>}
      {live && (!save || fields) && <><ProcessingAction document={document} run={run} start={start} />
        <Link className="text-link" onClick={select} to="/workspace/transform">Transform document</Link></>}
    </Panel>
  </ReadingDesk>
}

function ReviewDecision({ currentValues, invalid, save }: { currentValues:Fields; invalid:boolean; save:(review:Review)=>Promise<void> }) {
  const [notes, setNotes] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  async function decide(decision: ReviewDecision) {
    if (!currentValues || pending || (decision === 'Accepted' && invalid)) return
    setPending(true)
    try {
      await save({ decision, fields: { ...currentValues }, notes, date: new Date().toISOString() })
      setNotes('')
      notify(guestMode()?'Review saved for this session.':'Review saved.')
      setMessage('Review saved: ' + decision.toLowerCase() + '.')
    } catch (error) { setMessage(errorMessage(error, 'Could not save this review.')) }
    finally { setPending(false) }
  }

  return <>
      <label className="stack-field">Review notes<textarea maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} /></label>
      <div className="actions"><button className="button button-primary" type="button" disabled={pending || invalid} onClick={() => { void decide('Accepted') }}>Accept</button><button className="button danger" type="button" disabled={pending} onClick={() => { void decide('Rejected') }}>Reject</button></div>
      <p className="small muted" role="status"><Swap text={message}/></p>
  </>
}

export function ReviewEditor({ document, save }: { document: Document; save: (review: Review) => Promise<void> }) {
  const [values, setValues] = useState(document.fields)
  const live = !demoMode && document.kind === 'local'
  const { report, error, retry } = useReport(document)
  const currentValues = values ?? document.fields
  if (live && document.fields && !report) return <Panel title="Review"><ReportFeedback error={error} retry={retry} /></Panel>
  if (report?.kind === 'general') return <Panel title="Review"><ReportDetails report={report} /><ReportActions document={document} report={report} /></Panel>
  if (!currentValues) return <Panel title="Review"><p className="empty-state">This document has no extraction result to review.</p></Panel>
  const issues = report ? validateReviewedAmounts(currentValues, report) : validateInvoice(currentValues)
  return <div className="workspace-columns">
    <Panel title="Validation and corrections" actions={<StatusPill>{document.status}</StatusPill>}>
      {issues.length ? <ul className="issues" aria-live="polite">{issues.map(({ field, message }) => <li key={field} id={'issue-' + field}><AlertTriangle size={15} /><a href={'#review-' + field}><Swap text={message}/></a></li>)}</ul> : <p className="inline-status"><Check size={16} /> All editable field validations pass.</p>}
      <div className="field-list">{(Object.keys(fieldLabels) as FieldName[]).map((field) => <label key={field} className="stack-field">
        {fieldLabels[field]}<input id={'review-' + field}
          aria-invalid={issues.some(issue => issue.field === field)}
          aria-describedby={issues.some(issue => issue.field === field) ? 'issue-' + field : undefined} maxLength={240} value={currentValues[field]} onChange={(event) => setValues({ ...currentValues, [field]: event.target.value })} />
        <small className="muted">Original value · {document.fields && document.original?.[field] ? document.original[field] : 'Missing'}</small>
      </label>)}</div>
      <ReviewDecision currentValues={currentValues} invalid={!!issues.length} save={save} />
    </Panel>
    <Panel title="Review history">
      {document.reviews.length ? <ul className="timeline-list">{document.reviews.map((review) => <li key={review.id ?? review.date}><strong>{review.decision}</strong><small>{new Date(review.date).toLocaleString()}</small>{review.notes && <p>{review.notes}</p>}</li>)}</ul> : <p className="empty-state">{live ? 'Saved reviews will appear here.' : 'Completed reviews will appear here for this session.'}</p>}
    </Panel>
  </div>
}
