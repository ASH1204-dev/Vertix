import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, FileText, Plus, Search } from 'lucide-react'
import { Check, Download } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { useActionFeedback } from '../hooks/useActionFeedback'
import { HoldConfirm, Skeleton, Swap, notify } from '../components/Motion'
import { Dialog } from '../components/Dialog'
import { usePreferences } from '../hooks/Preferences'
import { draftStatusLabels, transformationTargets } from '../services/contracts'
import type { DraftPage, DraftSummary, HistorySort, Target } from '../services/contracts'
import { draftSessions } from '../services/draftSessions'
import { errorMessage, liveService } from '../services/workspace'
import { Panel, StatusPill } from './DocumentTools'
import { Flip } from './flip'
import { downloadSavedDraft } from './savedDraftDownload'

type Action = { kind: 'rename' | 'duplicate' | 'delete'; entry: DraftSummary }

const displayTime = new Intl.DateTimeFormat(undefined, { dateStyle:'medium', timeStyle:'short' })
const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export default function DocumentHistory() {
  const { reduced, preferences } = usePreferences()
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState<Target | ''>('')
  const [sort, setSort] = useState<HistorySort>('modified')
  const [offset, setOffset] = useState(0)
  const [revision, refresh] = useState(0)
  const key = JSON.stringify([query,target,sort,offset,revision])
  const [result, setResult] = useState<{ key: string; data?: DraftPage; error?: string }>()
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState<Action>()
  const [name, setName] = useState('')
  const [working, setWorking] = useState(false)
  const [actionError, setActionError] = useState('')
  const [downloading, setDownloading] = useState<string>()
  const exportFeedback = useActionFeedback()
  const exportTask = useRef<AbortController | null>(null)
  const grid = useRef<HTMLUListElement>(null)
  const pose = useRef<{ state: ReturnType<typeof Flip.getState>; width: number } | null>(null)
  const busy = result?.key !== key

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void liveService.listDrafts(query, target, sort, offset, controller.signal).then(data => {
        if (controller.signal.aborted) return
        pose.current = !reduced && grid.current
          ? { state:Flip.getState(grid.current.querySelectorAll('.history-flip')), width:window.innerWidth }
          : null
        setResult({ key, data })
      }, error => {
        if (!controller.signal.aborted) setResult({ key, error:errorMessage(error, 'Could not load document history.') })
      })
    }, query.trim() ? 220 : 0)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [query, target, sort, offset, key, reduced])
  useLayoutEffect(() => {
    const previous = pose.current
    pose.current = null
    if (!previous || !grid.current || reduced || previous.width !== window.innerWidth) return
    const flip = Flip.from(previous.state, {
      targets:grid.current.querySelectorAll('.history-flip'),
      duration:preferences.motion === 'subtle' ? .15 : .26, ease:'power2.out', scale:false,
    })
    const finish = () => { flip.progress(1).kill() }
    window.addEventListener('resize', finish, { once:true })
    return () => { window.removeEventListener('resize', finish); finish() }
  }, [result, reduced, preferences.motion])
  useEffect(() => () => exportTask.current?.abort(), [])

  function choose(kind: Action['kind'], entry: DraftSummary) {
    setName(entry.name)
    setActionError('')
    setAction({ kind, entry })
  }

  async function apply() {
    if (!action || working) return
    setWorking(true)
    setActionError('')
    const { entry, kind } = action
    try {
      if (kind === 'rename') {
        await liveService.renameDraft(entry.id, entry.revision, name.trim())
        setNotice('Document renamed.')
      } else if (kind === 'duplicate') {
        await liveService.duplicateDraft(entry.id, entry.revision)
        setNotice('Copy saved to document history.')
      } else {
        await liveService.deleteDraft(entry.id, entry.revision)
        draftSessions.forget(entry.id)
        setNotice('Document deleted.')
      }
      notify(kind === 'delete' ? 'Document deleted.' : kind === 'duplicate' ? 'Copy saved.' : 'Document renamed.')
      setAction(undefined)
      setOffset(0)
      refresh(value => value + 1)
    } catch (error) {
      notify('Could not update the document.',true)
      setActionError(errorMessage(error, 'Could not update the document.'))
    } finally { setWorking(false) }
  }

  async function download(entry: DraftSummary) {
    if (exportTask.current) return
    const controller = new AbortController()
    exportTask.current = controller
    exportFeedback.clear()
    setDownloading(entry.id)
    setNotice('')
    try {
      await downloadSavedDraft(entry, 'pdf', 1, controller.signal)
      exportFeedback.complete(entry.id)
      setNotice('PDF download started.')
      refresh(value => value + 1)
    } catch (error) {
      if (!controller.signal.aborted) setNotice(errorMessage(error, 'Could not download the PDF.'))
    } finally {
      if (!controller.signal.aborted) setDownloading(undefined)
      if (exportTask.current === controller) exportTask.current = null
    }
  }

  return <>
    <Panel title="Generated documents" actions={<Link className="button button-primary" to="/workspace/transform"><Plus size={15} /> New document</Link>}>
      <div className="history-toolbar">
        <label className="stack-field">Search documents
          <span className="field-icon"><Search size={15} /><input type="search" maxLength={120} value={query}
            placeholder="Enter a name" onChange={event => { setOffset(0); setQuery(event.target.value) }} /></span>
        </label>
        <label className="stack-field">Document type<select value={target} onChange={event => { setOffset(0); setTarget(event.target.value as Target | '') }}>
          <option value="">All types</option>
          {transformationTargets.map(type => <option value={type} key={type}>{title(type)}</option>)}
        </select></label>
        <label className="stack-field">Sort documents<select value={sort} onChange={event => { setOffset(0); setSort(event.target.value as HistorySort) }}>
          <option value="modified">Last modified</option><option value="created">Date created</option>
        </select></label>
        <button className="text-link" type="button" onClick={() => refresh(value => value + 1)}>Refresh history</button>
      </div>
      <p className="small" role="status"><Swap text={notice || (busy ? 'Loading saved documents…' : '')}/></p>
      {!busy && result?.error && <p role="alert">{result.error}</p>}
      {!busy && result?.data?.items.length === 0 && <p className="empty-state">{query || target
        ? 'No documents match your search.' : 'Your saved drafts and generated documents appear here.'}</p>}
    </Panel>
    {busy && !result?.data?.items.length && <div className="history-grid" aria-hidden="true">
      {[1,2,3].map(key => <Skeleton key={key} kind="card" label="Loading saved documents…"/>)}
    </div>}
    {!!result?.data?.items.length && <ul className="history-grid" aria-busy={busy} ref={grid}>
      {result.data.items.map(entry => <li key={entry.id} data-flip-id={entry.id} className="history-flip">
        <article className="panel history-card">
          <div className="history-heading">
            <FileText size={19} aria-hidden="true" />
            <div><h2>{entry.name}</h2><p className="small muted">{title(entry.target)}{entry.incomplete && entry.status === 'exported' ? ' · Draft copy' : ''}</p></div>
            <StatusPill>{draftStatusLabels[entry.status]}</StatusPill>
          </div>
          {entry.source_name && <p className="small muted">Source · {entry.source_name}</p>}
          <dl className="history-dates">
            <div><dt>Created</dt><dd><time dateTime={entry.created_at}>{displayTime.format(new Date(entry.created_at))}</time></dd></div>
            <div><dt>Modified</dt><dd><time dateTime={entry.modified_at}>{displayTime.format(new Date(entry.modified_at))}</time></dd></div>
          </dl>
          <div className="actions">
            <Link className="button" to={'/workspace/transform?draft=' + entry.id} aria-label={'Open ' + entry.name}>Open document <ArrowRight size={14} /></Link>
            <button className="button" type="button" disabled={busy || !!downloading} onClick={() => { void download(entry) }}
              aria-label={'Download PDF for ' + entry.name}><StateIcon icon={exportFeedback.completed === entry.id ? Check : Download} size={14} />{downloading === entry.id ? 'Preparing…' : 'PDF'}</button>
          </div>
          <div className="actions">
            <button className="text-link" type="button" disabled={busy} onClick={() => choose('rename',entry)}>Rename</button>
            <button className="text-link" type="button" disabled={busy} onClick={() => choose('duplicate',entry)}>Duplicate</button>
            <button className="text-link danger" type="button" disabled={busy} onClick={() => choose('delete',entry)}>Delete</button>
          </div>
        </article>
      </li>)}
    </ul>}
    {(offset > 0 || result?.data?.next_offset != null) && <div className="actions">
      <button className="button" type="button" disabled={busy || offset === 0} onClick={() => setOffset(value => Math.max(0,value-20))}>Previous page</button>
      <button className="button" type="button" disabled={busy || result?.data?.next_offset == null} onClick={() => setOffset(value => value+20)}>Next page</button>
    </div>}
    <Panel title="Original sources" actions={<Link className="text-link" to="/workspace/documents">Open source library <ArrowRight size={14} /></Link>}>
      <p className="muted small">Find previously processed PDFs, images and pasted text, along with their extraction and review records.</p>
    </Panel>
    {action && <Dialog title={title(action.kind) + ' document'} busy={working} onClose={() => setAction(undefined)}>
      <form onSubmit={event => { event.preventDefault(); if (action.kind !== 'delete') void apply() }}>
        {action.kind === 'rename' ? <label className="stack-field">Document name
          <input autoFocus maxLength={120} required value={name} onChange={event => setName(event.target.value)} />
        </label> : <p>{action.kind === 'delete'
          ? 'Delete “' + action.entry.name + '” from document history? Its original source and extraction will still be available.'
          : 'Save an independent copy of “' + action.entry.name + '”?'}</p>}
        {actionError && <p className="issues" role="alert">{actionError}</p>}
        <div className="actions">
          <button className="button" type="button" disabled={working} onClick={() => setAction(undefined)}>Cancel</button>
          {action.kind === 'delete'
            ? <HoldConfirm busy={working} confirm={apply}>delete document</HoldConfirm>
            : <button className="button button-primary" disabled={working || (action.kind === 'rename' && !name.trim())}
              type="submit">{working ? 'Working…' : title(action.kind) + ' document'}</button>}
        </div>
      </form>
    </Dialog>}
  </>
}
