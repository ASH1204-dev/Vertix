import { useState } from 'react'
import { ArrowRight, Check, CircleAlert, Play } from 'lucide-react'
import { Swap } from '../components/Motion'
import { DocumentSelect, Panel, StatusPill } from './DocumentTools'
import { demoMode } from '../services/workspace'
import { processingStages } from '../services/contracts'
import type { Document, PipelineEvent } from '../services/contracts'

const descriptions = [
  'Register the source document and make it available to the pipeline.',
  'Detect page boundaries and text regions.',
  'Read text from image regions. This simulation uses fixture data.',
  'Map document text to the invoice schema.',
  'Check required fields and invoice arithmetic.',
  'Hold the structured demonstration result in browser memory.',
]

export type PipelineRun = { status: 'idle' | 'running' | 'complete' | 'error'; events: PipelineEvent[]; documentId?: string; error?: string }

export function Pipeline({ documents, selected, select, run, start }: { documents: Document[]; selected?: Document; select: (id: string) => void; run: PipelineRun; start: (document: Document, fail: boolean) => void }) {
  const [node, setNode] = useState<number>()
  const [fail, setFail] = useState(false)
  const synthetic = selected?.kind === 'sample'
  const events = run.documentId === selected?.id ? run.events : []
  const status = run.documentId === selected?.id ? run.status : 'idle'
  const latest = events.at(-1)
  const current = latest ? processingStages.indexOf(latest.stage) : 0
  const index = node ?? current
  const progress = latest?.progress ?? 0
  return <>
    <Panel title={synthetic ? "Document processing simulation" : "Document processing"} actions={<StatusPill><Swap text={status}/></StatusPill>}>
      <div className="pipeline-controls">
        <DocumentSelect documents={documents} selected={selected} select={select} samplesOnly={demoMode} />
        {synthetic && <label className="checkbox"><input type="checkbox" checked={fail} onChange={(event) => setFail(event.target.checked)} /> Simulate an OCR failure</label>}
        <button type="button" className="button button-primary" disabled={!selected || run.status === 'running'} onClick={() => { if (selected) { setNode(undefined); start(selected, synthetic && fail) } }}><Play size={15} /> {run.status === 'running' ? (synthetic ? 'Simulating…' : 'Processing…') : synthetic ? 'Run simulation' : 'Process document'}</button>
      </div>
      <div className="pipeline-nodes">
        {processingStages.map((stage, i) => <button key={stage} type="button" aria-pressed={index === i} className={i === current && status === 'running' ? 'current-node' : ''} onClick={() => setNode(i)}>
          <span className="mono">0{i + 1}</span><strong>{stage}</strong>{i < current || status === 'complete' ? <Check size={15} /> : <ArrowRight size={15} />}
        </button>)}
      </div>
      <p className="muted small"><strong>{processingStages[index]}</strong> · {synthetic ? descriptions[index] : node === undefined ? latest?.message : ''}</p>
      <div className="pipeline-progress"><progress max={100} value={progress} aria-label={synthetic ? "Simulation progress" : "Processing progress"} /><span className="mono">{progress}%</span></div>
      {status === 'error' && run.error && <p className="issues" role="alert"><CircleAlert size={17} /> {run.error}</p>}
    </Panel>
    <Panel title="Stage log">
      {events.length ? <ul className="log-list" aria-live="polite">{events.map(({ stage, message, progress: value }, i) => <li key={i}><span>{String(value).padStart(3, '0')}%</span><b>{stage}</b><span>{message}</span></li>)}</ul> : <p className="empty-state">Start processing to inspect stage logs.</p>}
    </Panel>
  </>
}
