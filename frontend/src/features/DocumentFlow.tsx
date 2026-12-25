import { useEffect, useRef, useState } from 'react'
import { FileDrop } from '../components/FileDrop'
import { Link } from 'react-router-dom'
import { animate, stagger } from 'animejs'
import { ArrowRight, FileText, Upload } from 'lucide-react'
import { ArrowDownToLine, Check, Clipboard } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { useActionFeedback } from '../hooks/useActionFeedback'
import { useIntakeActions } from '../components/IntakeActions'
import { DocumentPreview } from './DocumentPreview'
import { usePreferences } from '../hooks/Preferences'
import { sampleDocuments } from '../fixtures/samples'
import { demoService } from '../services/demo'
import { Panel } from './DocumentTools'
import type { InputSource } from '../hooks/Intake'
import type { Document, Fields } from '../services/contracts'
import { downloadJson, organizeText } from './organizeText'
import { demoMode, onlineMode } from '../services/workspace'
import type { PipelineRun } from './Pipeline'
import { ProcessingAction, ReportActions, ReportDetails, ReportFeedback, useReport } from './LiveResults'
import type { OrganizedText } from './organizeText'

type Result = { kind: 'example'; fields: Fields } | { kind: 'text'; data: OrganizedText }

export function DocumentFlow({ source, update, review, example, run, start }: {
  source: InputSource | null
  update: (source: InputSource | null) => void
  review: (id: string) => void
  example?: Document
  run: PipelineRun
  start: (document: Document, fail: boolean) => void
}) {
  const intake = useIntakeActions(update)

  return <>
    {!source ? <section className="quick-start">
      <FileDrop onFiles={intake.drop} />
      <div className="quick-start-icon"><Upload size={27} strokeWidth={1.5} /></div>
      <h2>Add a document</h2>
      <p>Drop a PDF or image here, or paste your text.</p>
      <div className="intake-actions">{intake.actions}</div>
      <button type="button" className="text-link" onClick={() => update({ kind: 'example' })}>Try an example <ArrowRight size={15} /></button>
      {intake.message}
    </section> : source.kind === 'file' && !demoMode ? <LiveFlow key={source.document.id} document={source.document}
      run={run} start={() => start(source.document, false)} reset={() => update(null)} select={() => review(source.document.id)} />
    : <FlowContent key={source.kind === 'file' ? source.document.id : source.kind === 'text' ? source.text : source.kind}
      source={source} example={example ?? sampleDocuments[0]} reset={() => update(null)} useExample={() => update({ kind: 'example' })} review={review} />}
    {source && <FileDrop onFiles={files => {
      if (window.confirm('Replace the open document? Unsaved results will be lost.')) intake.drop(files)
    }} />}
    {source && intake.message}
    {intake.picker}
    {intake.dialog}
  </>
}

function LiveFlow({ document, run, start, reset, select }: {
  document: Document
  run: PipelineRun
  start: () => void
  reset: () => void
  select: () => void
}) {
  const { report, error, retry } = useReport(document)
  return <div className="flow-workbench">
    <div className="flow-heading">
      <div className="flow-steps" aria-label="Document workflow"><span>1. Add</span><span aria-current={!report ? 'step' : undefined}>2. Extract</span><span aria-current={report ? 'step' : undefined}>3. Review</span></div>
      <button type="button" className="text-link" onClick={reset}>Start over</button>
    </div>
    <div className="workspace-columns">
      <DocumentPreview key={document.id} document={document} />
      <Panel title={report ? 'Review your results' : 'Get useful details'}>
        <div className="flow-output">
          {report ? <>
            <ReportDetails report={report} />
            <Link className="text-link" to="/workspace/extraction" onClick={select}>Open extracted details <ArrowRight size={15} /></Link>
            <ReportActions document={document} report={report} />
          </> : document.fields ? <ReportFeedback error={error} retry={retry} /> :
            <p>{onlineMode ? 'Extract details with Groq. Use non-sensitive sources only.' : 'Extract details on this computer with the local model.'}</p>}
          <ProcessingAction document={document} run={run} start={start} />
          <Link className="text-link" to="/workspace/transform" onClick={select}>Transform document <ArrowRight size={15} /></Link>
        </div>
      </Panel>
    </div>
  </div>
}

function FlowContent({ source, example, reset, useExample, review }: {
  source: InputSource
  example: Document
  reset: () => void
  useExample: () => void
  review: (id: string) => void
}) {
  const [result, setResult] = useState<Result>()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [feedback, setFeedback] = useState('')
  const action = useActionFeedback()
  const { reduced } = usePreferences()
  const operation = useRef<AbortController>(null)
  const panel = useRef<HTMLDivElement>(null)
  const resultKind = result?.kind
  const document = source.kind === 'file' ? source.document : source.kind === 'example' ? example : undefined

  useEffect(() => () => operation.current?.abort(), [])

  useEffect(() => {
    if (reduced || !resultKind || !panel.current) return
    const animation = animate(panel.current.querySelectorAll('[data-result-row]'), {
      clipPath: ['inset(0 0 100% 0)', 'inset(0 0 0% 0)'], y: [8, 0], duration: 470, delay: stagger(55), ease: 'outQuart',
    })
    return () => { animation.revert() }
  }, [reduced, resultKind]) // Run on the transition into a result, then keep edits steady.

  async function extract() {
    if (source.kind === 'text') {
      setResult({ kind: 'text', data: organizeText(source.text) })
      return
    }
    if (source.kind !== 'example' || operation.current) return

    const controller = new AbortController()
    operation.current = controller
    setRunning(true)
    setProgress(0)
    setFeedback('')
    try {
      const response = await demoService.process(example, { signal: controller.signal, onProgress: (event) => setProgress(event.progress) })
      setResult({ kind: 'example', fields: response.fields })
    } catch (error) {
      if (!controller.signal.aborted) setFeedback(error instanceof Error ? error.message : 'The example could not be opened.')
    } finally {
      operation.current = null
      if (!controller.signal.aborted) setRunning(false)
    }
  }

  function output() {
    if (result?.kind === 'example') return { source: 'synthetic_demo', document: example.name, fields: result.fields }
    return result?.kind === 'text' ? result.data : null
  }

  return <div className="flow-workbench">
    <div className="flow-heading">
      <div className="flow-steps" aria-label="Document workflow"><span>1. Add</span><span aria-current={!result ? 'step' : undefined}>2. Extract</span><span aria-current={result ? 'step' : undefined}>3. Review</span></div>
      <button type="button" className="text-link" onClick={() => { if (source.kind !== 'text' || window.confirm('Clear your text and edits?')) reset() }}>Start over</button>
    </div>
    <div className="workspace-columns">
      {document ? <DocumentPreview key={document.id} document={document} highlight={!!result} /> :
        <Panel title="Your text"><pre className="input-preview">{source.kind === 'text' && source.text}</pre></Panel>}
      <Panel title={result ? 'Review your results' : 'Get useful details'}>
        <div ref={panel} className="flow-output">
          {source.kind === 'file' && <>
            <FileText className="flow-output-icon" size={27} />
            <h3>Your document is ready to preview.</h3>
            <p>Automatic extraction for personal files is still in development. Try the full flow with a sample invoice.</p>
            <button type="button" className="button button-primary" onClick={useExample}>Try an example <ArrowRight size={16} /></button>
          </>}
          {!result && source.kind !== 'file' && <>
            {source.kind === 'example' ? <p>See how a sample invoice becomes a set of details you can check and download.</p> :
              <p>Vertix turns labeled lines such as “Total: $25” into fields. Other lines stay together as notes.</p>}
            <button type="button" className="button button-primary" disabled={running} onClick={() => { void extract() }}>{running ? 'Reading the example…' : source.kind === 'example' ? 'Extract information' : 'Organize text'} <ArrowRight size={16} /></button>
            {running && <div className="flow-progress"><progress max={100} value={progress} aria-label="Example extraction progress" /><p className="small" role="status">Preparing the sample results…</p></div>}
          </>}
          {result?.kind === 'example' && <>
            <p data-result-row>These are demonstration results from the example invoice.</p>
            <dl className="detail-list">
              <div data-result-row><dt>Invoice number</dt><dd>{result.fields.invoiceId || 'Missing'}</dd></div>
              <div data-result-row><dt>Vendor</dt><dd>{result.fields.vendor || 'Missing'}</dd></div>
              <div data-result-row><dt>Total</dt><dd>{result.fields.total ? '$' + result.fields.total : 'Missing'}</dd></div>
            </dl>
            <Link className="text-link" to="/workspace/review" onClick={() => review(example.id)}>Check or correct invoice fields <ArrowRight size={15} /></Link>
          </>}
          {result?.kind === 'text' && <>
            <p data-result-row>Check these details before copying or downloading.</p>
            <div className="organized-results">
              {result.data.fields.map(({ label, value }, index) => <label className="stack-field" key={index} data-result-row>{label}
                <input value={value} onChange={(event) => {
                  const fields = result.data.fields.map((field, row) => row === index ? { ...field, value: event.target.value } : field)
                  setResult({ kind: 'text', data: { ...result.data, fields } })
                }} />
              </label>)}
              {result.data.notes.map((note, index) => <label className="stack-field" key={'note-' + index} data-result-row>Notes {result.data.notes.length > 1 && index + 1}
                <textarea rows={3} value={note} onChange={(event) => {
                  const notes = result.data.notes.map((text, row) => row === index ? event.target.value : text)
                  setResult({ kind: 'text', data: { ...result.data, notes } })
                }} />
              </label>)}
            </div>
          </>}
          {result && <div className="actions">
            <button className="button" type="button" onClick={() => {
              action.clear()
              if (!navigator.clipboard) { setFeedback('Clipboard unavailable. Download the results instead.'); return }
              void navigator.clipboard.writeText(JSON.stringify(output(), null, 2)).then(
                () => { action.complete('copy'); setFeedback('Results copied.') }, () => setFeedback('Clipboard unavailable. Download the results instead.'),
              )
            }}><StateIcon icon={action.completed === 'copy' ? Check : Clipboard} size={16} /> Copy results</button>
            <button className="button button-primary" type="button" onClick={() => {
              action.clear()
              try {
                downloadJson(result.kind === 'example' ? 'vertix-example.json' : 'vertix-results.json', output())
                action.complete('download')
                setFeedback('Download started.')
              } catch { setFeedback('Could not prepare the download. Please try again.') }
            }}><StateIcon icon={action.completed === 'download' ? Check : ArrowDownToLine} size={16} /> Download JSON</button>
          </div>}
          {feedback && <p className="small" role="status">{feedback}</p>}
        </div>
      </Panel>
    </div>
  </div>
}
