import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Swap, Tick, Skeleton, notify } from '../components/Motion'
import { Check, Download } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { useActionFeedback } from '../hooks/useActionFeedback'
import { ensureGuest, guestMode } from '../services/guest'
import { useIntakeActions } from '../components/IntakeActions'
import { FileDrop } from '../components/FileDrop'
import type { InputSource } from '../hooks/Intake'
import { draftStatusLabels, transformationTargets } from '../services/contracts'
import type { Document, PipelineEvent, SavedDraft, TransformationDraft, TransformationFormat } from '../services/contracts'
import { errorMessage, liveService } from '../services/workspace'
import { DocumentPreview } from './DocumentPreview'
import { Panel, StatusPill } from './DocumentTools'
import { DraftEditor } from './DraftEditor'
import { draftSessions, useDraftSession } from '../services/draftSessions'
import { downloadSavedDraft } from './savedDraftDownload'

type View = 'source' | 'extracted' | 'generated'
const formats: TransformationFormat[] = ['pdf','docx','png','jpeg','csv','json','txt']
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function OriginalExtraction({ draft }: { draft?: TransformationDraft }) {
  if (!draft) return <Panel title="Extracted information"><p className="empty-state">Generate a draft to see the values found in your source.</p></Panel>
  const fields = [...draft.fields, ...Object.entries(draft.reference_totals).map(([key, value]) =>
    ({ ...value, key:'source_' + key, label:'Source ' + key.replaceAll('_',' ') }))]
    .filter(field => field.value && field.evidence)
  const rows = draft.tables.flatMap(table => table.rows.map((row, index) => ({
    label:table.label + ' · Row ' + (index + 1),
    fields:table.columns.filter(column => row[column.key]?.evidence).map(column => ({ label:column.label, ...row[column.key] })),
  }))).filter(row => row.fields.length)
  return <Panel title="Extracted information">
    {fields.length === 0 && rows.length === 0 && <p className="empty-state">No source-backed values were found for this template.</p>}
    <div className="draft-stack">
      {fields.map(field => <details key={field.key}><summary>{field.label} · {field.value}</summary>
        <p className="muted small">Page {field.evidence!.page} · {field.evidence!.quote}</p></details>)}
      {rows.map((row,index) => <details key={index}><summary>{row.label}</summary><dl className="detail-list report-fields">
        {row.fields.map((field,column) => <div key={column}><dt>{field.label}</dt>
          <dd>{field.value}<p className="small muted">Page {field.evidence!.page} · {field.evidence!.quote}</p></dd></div>)}
      </dl></details>)}
    </div>
  </Panel>
}

type Props = {
  documents: Document[]
  selected?: Document
  select: (id: string) => void
  add: (source: InputSource | null) => void
}

function SourceControls({ documents, selected, select, add, busy }: Pick<Props, 'documents' | 'selected' | 'select' | 'add'> & { busy: boolean }) {
  const intake = useIntakeActions(add)
  return <div className="draft-stack">
    {!busy && <FileDrop onFiles={intake.drop} />}
    <label className="stack-field">Source document
      <select disabled={busy || intake.busy || !documents.length} value={selected?.id ?? ''} onChange={event => select(event.target.value)}>
        <option value="" disabled>{documents.length?'Choose a source':'Upload a file or paste text'}</option>
        {documents.map(document => <option key={document.id} value={document.id}>{document.name}</option>)}
      </select>
    </label>
    {!busy && <div className="intake-actions">{intake.actions}</div>}
    {intake.message}{intake.dialog}{intake.picker}
  </div>
}

function useDraftOutput(draft: TransformationDraft | undefined, preview: boolean) {
  const [checked, setChecked] = useState<{ input: TransformationDraft; output: TransformationDraft }>()
  const [pdf, setPdf] = useState<{ input: TransformationDraft; file: File }>()
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!draft) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setMessage('')
      void liveService.validateDraft(draft, controller.signal)
        .then(async output => {
          if (controller.signal.aborted) return
          setChecked({ input:draft, output })
          if (preview) {
            const blob = await liveService.exportDraft(output, 'pdf', 1, controller.signal)
            if (!controller.signal.aborted) setPdf({ input:draft, file:new File([blob], capital(draft.target) + ' preview.pdf',
              { type:'application/pdf', lastModified:Date.now() }) })
          }
        }, error => {
          if (!controller.signal.aborted) setMessage(errorMessage(error, 'Could not validate the draft.'))
        })
        .catch(error => { if (!controller.signal.aborted) setMessage(errorMessage(error, 'Could not render the draft.')) })
    }, preview ? 260 : 160)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [draft, preview, retry])

  return {
    checked:checked?.input === draft ? checked?.output : undefined,
    pdf:pdf?.input === draft ? pdf?.file : undefined,
    message, retry:() => setRetry(value => value + 1),
  }
}

function ExportControls({ record, checked, pageCount, active }: {
  record: SavedDraft
  checked?: TransformationDraft
  pageCount: number
  active: RefObject<AbortController | null>
}) {
  const [format, setFormat] = useState<TransformationFormat>('pdf')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const feedback = useActionFeedback()
  const image = format === 'png' || format === 'jpeg'
  const selectedPage = Math.min(page, Math.max(1,pageCount))
  async function download() {
    if (busy || active.current) return
    feedback.clear()
    setBusy(true)
    setMessage('')
    const task = new AbortController()
    active.current = task
    try {
      const current = await draftSessions.flush(record.id)
      await downloadSavedDraft(current, format, selectedPage, task.signal)
      feedback.complete(format)
      setMessage('Download started.')
      void liveService.getDraft(record.id, task.signal).then(saved => {
        if (!task.signal.aborted) draftSessions.adopt(saved)
      }, () => {})
    } catch (error) {
      if (!task.signal.aborted) { setMessage(errorMessage(error, 'Could not generate the selected file.')); notify('Export failed.',true) }
    } finally {
      if (active.current === task) active.current = null
      if (!task.signal.aborted) setBusy(false)
    }
  }

  return <div className="draft-stack">
    <div className="actions">
      <label className="stack-field">Export format<select className="export-format" value={format} onChange={event => { feedback.clear(); setFormat(event.target.value as TransformationFormat) }}>
        {formats.map(value => <option key={value} value={value}>{value.toUpperCase()}</option>)}
      </select></label>
      {image && <label className="stack-field">Image page<input type="number" min={1} max={pageCount || 1} disabled={!pageCount}
        value={selectedPage} onChange={event => { feedback.clear(); setPage(Math.max(1,Number(event.target.value) || 1)) }} /></label>}
      <button type="button" className="button button-primary" disabled={busy || (image && (!checked || !pageCount))}
        onClick={() => { void download() }}><StateIcon icon={feedback.completed === format ? Check : Download} size={15} /> <Swap text={busy ? 'Preparing file…' : 'Download document'}/></button>
    </div>
    {image && <p className="muted small">{pageCount ? pageCount + ' pages. Each download contains the selected page.' : 'Open the generated preview to select an image page.'}</p>}
    <p className="small" role="status"><Swap text={message}/></p>
  </div>
}

export default function Transformation({ documents, selected, select, add }: Props) {
  const [search, setSearch] = useSearchParams()
  const id = search.get('draft') ?? ''
  const session = useDraftSession(id)
  const record = session?.record
  const phase = session?.phase
  const lastSave = useRef<{id:string; phase?:string}>({id:''})
  useEffect(() => {
    if (id && id === lastSave.current.id && lastSave.current.phase === 'saving') {
      if (phase === 'saved') notify(guestMode()?'Updated for this guest session.':'Changes saved.')
      if (phase === 'failed') notify('Save failed.',true)
    }
    lastSave.current = {id,phase}
  },[phase,id])
  const target = record?.target ?? transformationTargets.find(type => type === search.get('type')) ?? 'invoice'
  const [viewChoice, setViewChoice] = useState<{ id: string; view: View }>()
  const view = viewChoice?.id === id ? viewChoice.view : id ? 'generated' : 'source'
  const setView = (next: View) => setViewChoice({ id, view:next })
  const [viewError, setViewError] = useState<{ id: string; message: string }>()
  const [reload, setReload] = useState(0)
  const [retainedSource, setRetainedSource] = useState<Document>()
  const [sourceError, setSourceError] = useState('')
  const [saveActionError, setSaveActionError] = useState('')
  const sources = documents.filter(document => document.kind === 'local')
  const sourceId = id ? record?.source_id : selected?.id
  const inLibrary = sources.find(document => document.id === sourceId)
  const source = inLibrary ?? (retainedSource?.id === sourceId ? retainedSource : undefined)
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    void liveService.getDraft(id, controller.signal).then(saved => {
      if (!controller.signal.aborted) {
        draftSessions.adopt(saved)
        setViewError(undefined)
      }
    }, error => {
      if (!controller.signal.aborted) setViewError({ id, message:errorMessage(error, 'Could not open the saved document.') })
    })
    return () => controller.abort()
  }, [id, reload])
  useEffect(() => {
    if (!id || !sourceId || inLibrary) return
    const controller = new AbortController()
    void liveService.document(sourceId, controller.signal).then(saved => {
      if (!controller.signal.aborted) { setRetainedSource(saved); setSourceError('') }
    }, error => {
      if (!controller.signal.aborted) setSourceError(errorMessage(error, 'Could not open the saved source.'))
    })
    return () => controller.abort()
  }, [id, sourceId, inLibrary])
  const [event, setEvent] = useState<PipelineEvent>()
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [pageInfo, setPageInfo] = useState<{ file: File; count: number }>()
  const task = useRef<AbortController | null>(null)
  const exportTask = useRef<AbortController | null>(null)
  const output = useDraftOutput(session?.draft, view === 'generated')
  const checked = output.checked ?? session?.draft
  const capturePages = useCallback((count: number) => {
    if (output.pdf) setPageInfo({ file:output.pdf, count })
  }, [output.pdf])
  useEffect(() => () => { task.current?.abort(); exportTask.current?.abort() }, [])

  async function start(useSource: boolean) {
    if (task.current || (useSource && !source)) return
    if (!await ensureGuest('archive') || task.current) return
    const controller = new AbortController()
    task.current = controller
    setRunning(true)
    setEvent(undefined)
    setError('')
    try {
      const saved = useSource && source
        ? await liveService.transform(source.id, target, controller.signal, setEvent)
        : await liveService.newDraft(target, source?.id ?? null, controller.signal)
      if (controller.signal.aborted) return
      draftSessions.adopt(saved)
      setSearch({ draft:saved.id })
    } catch (error) {
      if (!controller.signal.aborted) setError(errorMessage(error, 'Could not generate a draft.'))
    } finally {
      if (task.current === controller) task.current = null
      if (!controller.signal.aborted) setRunning(false)
    }
  }

  function recover(keepEdits: boolean) {
    const prompt = keepEdits ? 'Replace the latest saved fields with your edits?' : 'Discard your unsaved changes and open the latest saved version?'
    if (!window.confirm(prompt)) return
    setSaveActionError('')
    void draftSessions.resolve(id, keepEdits).catch(error => setSaveActionError(errorMessage(error, 'Could not resolve the conflict.')))
  }

  if (id && !record) return <Panel title="Open saved document">
    {viewError?.id === id ? <div role="alert">
      <p>{viewError.message}</p><button className="text-link" type="button" onClick={() => setReload(value => value + 1)}>Retry</button>
    </div> : <Skeleton label="Opening saved document…"/>}
    <div className="actions">{guestMode()?<span className="small">Guest draft · Export before leaving</span>:<Link className="text-link" to="/workspace/history">Document history</Link>}</div>
  </Panel>

  return <>
    {!record && <div className="binding-title"><h1>Transform <i>into</i> {target==='invoice'?'an':'a'} <i>{target}.</i></h1>
      <p>{source ? 'Review the original before creating your draft.' : 'Choose a source to extract from, or start with blank fields.'}</p></div>}
    {record ? <Panel title={record.name} actions={<StatusPill>{draftStatusLabels[record.status]}</StatusPill>}>
      <div className="history-meta"><span>{capital(record.target)}</span><time dateTime={record.modified_at}>{new Date(record.modified_at).toLocaleString()}</time></div>
      <div className="actions">
        {guestMode()?<span className="small">Guest draft · Export before leaving</span>:<Link className="text-link" to="/workspace/history">Document history</Link>}
        <Link className="text-link" to={'/workspace/transform?type=' + record.target} onClick={() => setViewChoice(undefined)}>New document</Link>
      </div>
    </Panel> : <Panel title="Choose source and output">
      <div className="workspace-columns">
        <SourceControls documents={sources} selected={source} select={id => { select(id); setError(''); setView('source') }} add={add} busy={running} />
        <div className="draft-stack">
          <label className="stack-field">Output type<select value={target} disabled={running} onChange={event => { setSearch({ type:event.target.value }, { replace:true }); setError('') }}>
            {transformationTargets.map(type => <option key={type} value={type}>{capital(type)}</option>)}
          </select></label>
          <div className="actions">
            <button type="button" className="button button-primary" disabled={!source || running} onClick={() => { void start(true) }}><Swap text={running ? 'Processing…' : 'Generate draft'}/></button>
            <button type="button" className="button" disabled={running} onClick={() => { void start(false) }}>Start with blank fields</button>
          </div>
          {running && <div className="flow-progress"><progress max={100} value={event?.progress} aria-label="Transformation progress" />
            <p role="status" className="small"><Swap text={event?.message ?? 'Contacting the processor…'}/></p></div>}
          {error && <p className="issues" role="alert">{error}</p>}
        </div>
      </div>
    </Panel>}
    {!record && source && <DocumentPreview key={source.id} document={source}/>}
    {record && <><div className="segmented" role="group" aria-label="Document views">
      {([['source','Original source'],['extracted','Extracted information'],['generated','Generated preview']] as const).map(([id,label]) =>
        <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
    </div>
    <div className="workspace-columns transformation-panes">
      {view === 'generated' && (output.pdf ? <DocumentPreview key={output.pdf.lastModified}
        document={{ id,name:output.pdf.name,kind:'local',added:'',status:'Ready',file:output.pdf,reviews:[] }}
        label="Generated document preview" onPageCount={capturePages} /> :
        <div className="viewer-slot preview-placeholder"><Panel title="Generated preview">{output.message
          ? <><p role="alert">{output.message}</p><button className="text-link" type="button" onClick={output.retry}>Retry preview</button></>
          : record ? <Skeleton kind="page" label="Refreshing document preview…"/> : <p className="empty-state">Create a draft to preview the generated document.</p>}</Panel></div>)}
      {view === 'extracted' && <OriginalExtraction draft={record?.original ?? undefined} />}
      {view === 'source' && (source ? <DocumentPreview key={source.id} document={source} /> :
        <Panel title="Original source"><p className="empty-state">{record?.source_name
          ? sourceError || (record.source_id ? 'Opening the saved source…' : 'The original file was removed. Its extracted evidence is retained.')
          : 'Choose a source, upload a file or paste your text.'}</p></Panel>)}
      <Panel title="Edit generated document" actions={session && <span className="draft-save small" role="status" data-state={session.phase}>
        {phase === 'saved' && <Tick/>}<Swap text={({ saving:'Saving…', saved:guestMode()?'Temporary draft':'Saved', failed:'Save failed' } as const)[session.phase]}/>
      </span>}>
        {record && session && checked ? <>
          {session.phase === 'failed' && <div className="notice">
            <p>{saveActionError || session.error}</p><div className="actions">
              {session.conflict ? <>
                <button className="button" type="button" onClick={() => recover(false)}>Open saved version</button>
                <button className="button" type="button" onClick={() => recover(true)}>Save my version</button>
              </> : <button className="button" type="button" onClick={() => { void draftSessions.flush(id).catch(() => {}) }}>Retry save</button>}
            </div>
          </div>}
          <DraftEditor key={'editor-' + id} draft={session.draft} computed={checked} update={draft => draftSessions.modify(id, draft)} />
          <details className="draft-findings" open={!!checked.findings.length || !!checked.warnings.length}>
            <summary><Swap text={checked.findings.length ? 'Validation · ' + checked.findings.length + ' to check' : 'Validation'}/></summary>
            {!output.checked && <p className="muted small" role="status">Checking current edits…</p>}
            {output.message && view !== 'generated' && <p role="alert">{output.message} <button type="button" className="text-link" onClick={output.retry}>Retry</button></p>}
            <ul className="issues">{checked.findings.map((item,index) => <li key={index}>{item.field} · {item.message}</li>)}
              {checked.warnings.map((warning,index) => <li key={'warning-' + index}>{warning}</li>)}</ul>
          </details>
          <ExportControls key={'export-' + id} record={record} checked={output.checked}
            pageCount={pageInfo?.file === output.pdf ? pageInfo?.count ?? 0 : 0} active={exportTask} />
        </> : <p className="empty-state">Choose a document type and create a draft.</p>}
      </Panel>
    </div></>}
  </>
}
