import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Sparkles } from 'lucide-react'
import { CopyIcon } from '../components/Motion'
import { useActionFeedback } from '../hooks/useActionFeedback'
import { Link } from 'react-router-dom'
import { usePreferences } from '../hooks/Preferences'
import { demoMode, errorMessage, liveService, onlineMode } from '../services/workspace'
import { supabase } from '../services/account'
import type { Models, OCRStatus } from '../services/contracts'
import { Panel, StatusPill } from './DocumentTools'

const models = [{ id: 'llama3.2', name: 'Llama 3.2' }, { id: 'qwen2.5', name: 'Qwen 2.5' }]
const example = JSON.stringify({ source: 'synthetic_demo', invoice_id: 'INV-1042', vendor: 'Northline Materials', total: 1339.2 }, null, 2)

function useRuntime() {
  const [runtime, setRuntime] = useState<{ api?: boolean; cloud?: boolean; models?: Models; ocr?: OCRStatus }>({})
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (demoMode) return
    const controller = new AbortController()
    const { signal } = controller
    void liveService.health(signal).then(() => { if (!signal.aborted) setRuntime(state => ({ ...state, api:true })) },
      () => { if (!signal.aborted) setRuntime(state => ({ ...state, api:false })) })
    void liveService.models(signal).then(models => { if (!signal.aborted) setRuntime(state => ({ ...state, models })) }, () => {})
    void liveService.ocr(signal).then(ocr => { if (!signal.aborted) setRuntime(state => ({ ...state, ocr })) }, () => {})
    void liveService.storage().then(storage => { if (!signal.aborted) setRuntime(state => ({ ...state, cloud:storage.cloudConfigured })) }, () => {})
    return () => controller.abort()
  }, [revision])
  return { ...runtime, refresh:() => { setRuntime({}); setRevision(value => value + 1) } }
}

export function Playground() {
  const { preferences } = usePreferences()
  const runtime = useRuntime()
  const [model, setModel] = useState(preferences.model)
  const request = useRef<AbortController>(null)
  const installed = runtime.models?.models ?? []
  const activeModel = installed.includes(model) ? model : runtime.models?.model ?? ''
  const [prompt, setPrompt] = useState('')
  const [temperature, setTemperature] = useState(.2)
  const [limit, setLimit] = useState(256)
  const [message, setMessage] = useState('')
  const [response, setResponse] = useState('')
  const copyFeedback = useActionFeedback()
  const [loading, setLoading] = useState(false)
  const timer = useRef<number>(undefined)
  useEffect(() => () => { window.clearTimeout(timer.current); request.current?.abort() }, [])

  function generate() {
    copyFeedback.clear()
    if (!prompt.trim()) { setMessage(demoMode ? 'Enter a prompt to generate a sample response.' : 'Enter a prompt.'); return }
    if (!demoMode) {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      setLoading(true)
      setMessage('')
      setResponse('')
      void liveService.playground(prompt.trim(), activeModel, controller.signal)
        .then(result => {
          if (!controller.signal.aborted) {
            setResponse(result.answer)
            setMessage(result.model + ' · ' + (result.latencyMs / 1000).toFixed(2) + ' s')
          }
        }, error => {
          if (!controller.signal.aborted) setMessage(errorMessage(error, 'Local inference failed.'))
        }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
      return
    }
    setLoading(true)
    setMessage('')
    setResponse('')
    timer.current = window.setTimeout(() => {
      setResponse(example)
      setLoading(false)
    }, 700)
  }

  return <>
    <p className="notice"><StatusPill>{demoMode ? 'Model offline' : runtime.models?.available ? 'Ollama connected' : 'Ollama unavailable'}</StatusPill>
      {demoMode ? ' Generate returns a fixed synthetic invoice example.' : ' Prompts run on this computer.'}
      {!demoMode && <button type="button" className="text-link" onClick={runtime.refresh}>Check again</button>}
    </p>
    <div className="workspace-columns">
      <Panel title="Prompt">
        <div className="field-list">
          <label className="stack-field">Model preference<select value={demoMode ? model : activeModel} onChange={(event) => setModel(event.target.value)}>{(demoMode ? models : installed.map(id => ({ id, name:id }))).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label className="stack-field">Prompt<textarea rows={6} maxLength={demoMode ? undefined : 600} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Extract the invoice ID and total from the sample." /></label>
          {demoMode && <><label className="stack-field">Temperature · {temperature}<input type="range" min={0} max={1} step={.1} value={temperature} onChange={(event) => setTemperature(Number(event.target.value))} /></label>
          <label className="stack-field">Max tokens<select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>{[128, 256, 512].map((value) => <option key={value}>{value}</option>)}</select></label></>}
        </div>
        <div className="actions"><button type="button" disabled={loading || (!demoMode && !installed.includes(activeModel))} className="button button-primary" onClick={generate}><Sparkles size={16} /> {demoMode ? "Generate sample" : "Generate"}</button><button type="button" className="button" onClick={() => { window.clearTimeout(timer.current); request.current?.abort(); copyFeedback.clear(); setLoading(false); setPrompt(''); setResponse(''); setMessage('') }}><RotateCcw size={15} /> Clear</button></div>
        {message && <p className="muted small" role="status">{message}</p>}
      </Panel>
      <Panel title="Response" actions={<StatusPill>{demoMode ? "Synthetic example" : "Local inference"}</StatusPill>}>
        {loading ? <p className="empty-state" role="status">{demoMode ? "Preparing sample response…" : "Waiting for Ollama…"}</p> : response ? <><pre className="workspace-code">{response}</pre><button className="button" type="button" onClick={() => {
          copyFeedback.clear()
          if (!navigator.clipboard) { setMessage('Clipboard unavailable.'); return }
          void navigator.clipboard.writeText(response).then(() => {
            copyFeedback.complete(response)
            setMessage(demoMode ? 'Sample copied.' : 'Response copied.')
          }, () => setMessage('Clipboard unavailable.'))
        }}><CopyIcon copied={copyFeedback.completed === response} /> Copy</button></> : <p className="empty-state">{demoMode ? "Generate a sample to inspect the response format." : "Run a prompt to see the model response."}</p>}
      </Panel>
    </div>
  </>
}

export function Settings() {
  const { preferences, update, reduced } = usePreferences()
  const runtime = useRuntime()
  return <div className="workspace-columns">
    <Panel title="Appearance and accessibility">
      <div className="field-list">
        <label className="stack-field">Display density<select value={preferences.density} onChange={(event) => update({ density: event.target.value === 'compact' ? 'compact' : 'comfortable' })}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
        <label className="stack-field">Motion intensity<select value={preferences.motion} onChange={(event) => update({ motion: event.target.value as typeof preferences.motion })}><option value="system">System preference</option><option value="subtle">Subtle</option><option value="reduced">Reduced motion</option></select></label>
        <p className="muted small">{reduced ? 'Reduced motion is active. The artwork and controls stay still.' : 'Choose Subtle for smaller movements or Reduced to turn motion off.'}</p>
      </div>
    </Panel>
    <Panel title="Model and connection">
      <div className="field-list">{!onlineMode && <label className="stack-field">Playground model<select value={demoMode || runtime.models?.models.includes(preferences.model) ? preferences.model : runtime.models?.model ?? ''} onChange={(event) => update({ model: event.target.value })}>{(demoMode ? models : (runtime.models?.models ?? []).map(id => ({ id, name:id }))).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <dl className="detail-list"><div><dt>FastAPI</dt><dd>{demoMode ? 'Demo mode' : runtime.api === undefined ? 'Checking' : runtime.api ? 'Connected' : 'Unavailable'}</dd></div><div><dt>{onlineMode ? 'Groq' : 'Ollama'}</dt><dd>{runtime.models?.available ? runtime.models.model : 'Unavailable'}</dd></div><div><dt>Tesseract OCR</dt><dd>{runtime.ocr?.available ? runtime.ocr.languages.join(', ') : 'Unavailable'}</dd></div><div><dt>Supabase</dt><dd>{runtime.cloud && supabase ? 'Configured' : 'Unavailable'}</dd></div></dl>
        {!demoMode && <button type="button" className="text-link" onClick={runtime.refresh}>Check connections</button>}
      </div>
    </Panel>
    <Panel title="Storage preferences">
      {onlineMode ? <p className="muted small">Sources and draft revisions are saved in your private Supabase workspace. Each request to process a source with Groq requires consent.</p> : <>
        <dl className="detail-list"><div><dt>Active mode</dt><dd>{demoMode ? 'Browser session' : 'Local SQLite and files'}</dd></div><div><dt>Local storage</dt><dd>{runtime.api ? 'Available' : 'Unavailable'}</dd></div><div><dt>Optional cloud storage</dt><dd>{runtime.cloud ? 'Enabled with consent' : 'Unavailable'}</dd></div></dl>
        <p className="muted small">{demoMode ? 'UI preferences persist locally. Documents and session edits live in browser memory.' : 'Documents and completed reviews are saved on this computer. Cloud copies require account sign-in and your consent.'}</p>
      </>}
    </Panel>
    <Panel title="About Vertix">
      <dl className="detail-list"><div><dt>Frontend version</dt><dd>0.1.0</dd></div><div><dt>Authentication</dt><dd>{supabase ? 'Supabase configured' : 'Unavailable'}</dd></div></dl><div className="actions"><Link className="text-link" to="/login">View sign-in</Link></div>
    </Panel>
  </div>
}
