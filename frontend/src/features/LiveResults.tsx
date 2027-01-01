import { useEffect, useState } from 'react'
import { CopyIcon, Skeleton, Swap, notify } from '../components/Motion'
import { Link } from 'react-router-dom'
import { Check, Download } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { useActionFeedback } from '../hooks/useActionFeedback'
import type { Document, ExtractionReport } from '../services/contracts'
import { guestMode } from '../services/guest'
import { demoMode, errorMessage, liveService } from '../services/workspace'
import type { PipelineRun } from './Pipeline'
import { downloadFile } from './organizeText'

export function useReport(document: Document) {
  const [result, setResult] = useState<{ id: string; report?: ExtractionReport; error?: string }>()
  const [retry, setRetry] = useState(0)
  const id = document.id
  const enabled = !demoMode && document.kind === 'local' && !!document.fields
  const version = document.reportVersion
  useEffect(() => {
    if (!enabled) return
    const request = new AbortController()
    void liveService.report(id, request.signal).then(
      report => { if (!request.signal.aborted) setResult({ id, report }) },
      error => { if (!request.signal.aborted) setResult({ id, error:errorMessage(error, 'Could not read the extraction report.') }) },
    )
    return () => request.abort()
  }, [id, enabled, retry, version])
  return { report:result?.id === id ? result.report : undefined, error:result?.id === id ? result.error : undefined,
    retry:() => { setResult(undefined); setRetry(value => value + 1) } }
}

export function ProcessingAction({ document, run, start }: { document: Document; run: PipelineRun; start: () => void }) {
  const active = run.documentId === document.id
  const running = active && run.status === 'running'
  const event = running ? run.events.at(-1) : undefined
  const resume = document.processingStatus === 'queued' || document.processingStatus === 'running'
  return <div>
    <div className="actions">
      <button type="button" className="button button-primary" disabled={run.status === 'running'} onClick={start}>
        <Swap text={running ? 'Extracting…' : resume ? 'Check processing' : document.fields ? 'Process again' : 'Extract information'}/>
      </button>
      {active && !guestMode() && run.events.length > 0 && <Link to="/workspace/pipeline" className="text-link">View processing log</Link>}
    </div>
    {running && <div className="flow-progress">
      <progress max={100} value={event?.progress} aria-label="Extraction progress" />
      <p className="small" role="status"><Swap text={event ? event.stage + ' · ' + event.message : 'Contacting the processing service…'}/></p>
    </div>}
    {active && run.status === 'error' && <p className="small" role="alert"><Swap text={run.error ?? ''}/></p>}
  </div>
}

function label(key: string) {
  return key.replaceAll('_', ' ').replace(/^./, first => first.toUpperCase())
}

function Value({ value }: { value: unknown }) {
  if (typeof value === 'string' || typeof value === 'number') return <>{value}</>
  if (Array.isArray(value)) return <ul>{value.map((item, i) => <li key={i}><Value value={item} /></li>)}</ul>
  if (value && typeof value === 'object') {
    if ('key' in value && 'value' in value && typeof value.key === 'string') return <>{value.key}{' · '}<Value value={value.value} /></>
    return <>{Object.entries(value).filter(([, item]) => item !== null).map(([key, item]) =>
      <span key={key} className="small">{label(key)}{' · '}<Value value={item} />{' '}</span>)}</>
  }
  return <>Missing</>
}

export function ReportDetails({ report, includeFields = true }: { report: ExtractionReport; includeFields?: boolean }) {
  const fields = Object.entries(report.data).filter(([, value]) => value !== null && value !== '' && !(Array.isArray(value) && !value.length))
  const methods = [...new Set(report.pages.map(page => ({ ocr:'Tesseract OCR', pdf_text:'PDF text', pasted:'Pasted text' })[page.source]))]
  return <>
    <p className="muted small">{label(report.kind)} · {methods.join(', ')} · {report.model}</p>
    {includeFields && (fields.length ? <dl className="detail-list report-fields">{fields.map(([key,value]) =>
      <div key={key} data-result-row><dt>{label(key)}</dt><dd><Value value={value} /></dd></div>)}</dl> :
      <p className="muted small">The model returned no usable fields. Check the source or retry.</p>)}
    {Object.keys(report.evidence).length > 0 && <details><summary>Source evidence</summary>
      <dl className="detail-list report-fields">{Object.entries(report.evidence).map(([key,ref]) => ref &&
        <div key={key}><dt>{label(key)}</dt><dd>Page {ref.page} · {ref.quote}</dd></div>)}</dl>
    </details>}
    {report.issues.length > 0 && <details><summary>Extraction checks ({report.issues.length})</summary>
      <ul className="issues">{report.issues.map((issue, index) => <li key={index}>{label(issue.field)} · {issue.message}</li>)}</ul>
    </details>}
  </>
}

export function ReportActions({ document, report }: { document: Document; report: ExtractionReport }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const feedback = useActionFeedback<'copy' | 'json' | 'csv'>()
  async function download(format: 'json' | 'csv') {
    feedback.clear()
    setBusy(true)
    try {
      const file = await liveService.export(document.id, format)
      downloadFile('vertix-' + document.id + '.' + format, file)
      feedback.complete(format)
      setMessage('Download started.')
    } catch (error) { setMessage(errorMessage(error, 'Could not download the report.')) }
    finally { setBusy(false) }
  }
  return <>
    <div className="actions">
      <button type="button" className="button" onClick={() => {
        feedback.clear()
        if (!navigator.clipboard) { setMessage('Clipboard unavailable. Download the results instead.'); return }
        void navigator.clipboard.writeText(JSON.stringify({ kind:report.kind, data:report.data, fields:document.fields }, null, 2))
          .then(() => { feedback.complete('copy'); setMessage('Results copied.'); notify('Results copied.') }, () => setMessage('Clipboard unavailable. Download the results instead.'))
      }}><CopyIcon copied={feedback.completed === 'copy'} /> Copy report</button>
      <button type="button" className="button" disabled={busy} onClick={() => { void download('json') }}><StateIcon icon={feedback.completed === 'json' ? Check : Download} size={15} /> Download report JSON</button>
      <button type="button" className="button" disabled={busy} onClick={() => { void download('csv') }}><StateIcon icon={feedback.completed === 'csv' ? Check : Download} size={15} /> Export CSV</button>
    </div>
    <p className="small" role="status"><Swap text={message}/></p>
  </>
}

export function ReportFeedback({ error, retry }: { error?: string; retry: () => void }) {
  return error
    ? <div role="alert"><p className="small">{error}</p><button type="button" className="text-link" onClick={retry}>Retry report</button></div>
    : <Skeleton label="Reading the saved extraction…"/>
}
