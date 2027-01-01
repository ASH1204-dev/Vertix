import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowRight, FileText } from 'lucide-react'
import { Check, Upload, X } from 'lucide'
import { StateIcon } from './StateIcon'
import { discardUpload, ensureGuest, guestMode, pendingUpload, subscribeUpload } from '../services/guest'
import { Swap, notify } from './Motion'
import { usePointerSurface } from '../hooks/motion'
import type { Document, PipelineEvent, Target } from '../services/contracts'
import type { InputSource } from '../hooks/Intake'
import { supportedFiles } from '../services/validation'
import { demoMode, liveFiles, liveService, onlineMode, uploadService } from '../services/workspace'

import { Dialog } from './Dialog'

type Transfer = {
  document?:Document
  target?:Target
  phase:'upload'|'extract'|'complete'|'review'|'retry'
  event?:PipelineEvent
  draft?:string
}

function UploadButton({ transfer, disabled, activate }: {
  transfer?:Transfer; disabled:boolean; activate:()=>void
}) {
  const phase = transfer?.phase
  const running = phase === 'upload' || phase === 'extract'
  const success = phase === 'review' || phase === 'complete'
  const progress = transfer?.event?.progress
  const label = phase === 'upload' ? 'Uploading…' : phase === 'extract' ? 'Extracting…'
    : phase === 'complete' ? 'Processing complete' : phase === 'review' ? 'Review document'
    : phase === 'retry' ? 'Retry extraction' : 'Upload document'
  const magnet = usePointerSurface<HTMLButtonElement>(false,!running)
  return <button ref={magnet} className="button button-primary intake-upload magnet" type="button"
    data-phase={phase} disabled={disabled} onClick={activate}
    title={running ? (phase === 'upload' ? 'Cancel upload' : 'Stop waiting for extraction') : undefined}
    aria-label={running ? (phase === 'upload' ? 'Cancel upload' : 'Stop waiting for extraction') : label}>
    <span className="magnet-content">
      <StateIcon icon={success ? Check : running ? X : Upload} size={18} strokeWidth={1.65} />
      <span className="transfer-label"><Swap text={label}/></span>
      {running && progress !== undefined && <small>{progress}%</small>}
    </span>
    {running && <span className="transfer-track" role="progressbar" aria-label={label}
      aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
      <i style={progress === undefined ? undefined : {transform:'scaleX('+progress/100+')'}}/>
    </span>}
  </button>
}

export function useIntakeActions(onReady: (source: InputSource, target?: Target, draft?:string) => void, quickReview = false) {
  const input = useRef<HTMLInputElement>(null)
  const resume=useSyncExternalStore(subscribeUpload,pendingUpload)
  const [uploadTarget, setUploadTarget] = useState<Target>()
  const [transfer,setTransfer] = useState<Transfer>()
  const task = useRef<AbortController | null>(null)
  const paste = usePointerSurface<HTMLButtonElement>()
  useEffect(() => () => task.current?.abort(),[])
  useEffect(() => {
    if (transfer?.phase !== 'complete') return
    const timer = window.setTimeout(() => setTransfer({...transfer,phase:'review'}),750)
    return () => clearTimeout(timer)
  },[transfer])
  const [pasteOpen, setPasteOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')



  const requested = useRef<Target | undefined>(undefined)
  function choose(target?: Target) {
    if (busy) return
    requested.current = target
    input.current?.click()
  }

  async function addFile(file?: File, target?: Target, existing?:Document) {
    if ((!file && !existing) || busy || task.current) return
    if (!await ensureGuest('archive',file) || task.current) return
    if(file)discardUpload()
    const controller = new AbortController()
    const { signal } = controller
    task.current = controller
    setBusy(true)
    setError('')
    let document = existing
    try {
      if (!document && file) {
        setTransfer({phase:'upload',target})
        document = await uploadService.upload(file,signal)
        signal.throwIfAborted()
        notify(demoMode ? 'Preview ready.' : 'Document uploaded.')
      }
      if (!document) return
      if (!quickReview || demoMode) {
        setTransfer(undefined)
        onReady({ kind:'file', document },target)
        return
      }
      const current:Transfer = { phase:'extract',document,target }
      setTransfer(current)
      const onProgress = (event:PipelineEvent) => {
        if (!signal.aborted) setTransfer({...current,event})
      }
      let draft:string | undefined
      if (target) {
        draft = (await liveService.transform(document.id,target,signal,onProgress)).id
      } else if (!document.fields) {
        await liveService.process(document,{ signal,onProgress })
        signal.throwIfAborted()
        document = { ...document,...await liveService.document(document.id,signal) }
      }
      signal.throwIfAborted()
      setTransfer({phase:'complete',document,target,draft})
    } catch (problem) {
      if (signal.aborted) return
      setTransfer(document ? {phase:'retry',document,target} : undefined)
      setError(problem instanceof Error ? problem.message : 'This document could not be opened.')
      if (!(problem instanceof DOMException && problem.name === 'AbortError')) notify('Could not complete the request.',true)
    } finally {
      if (task.current === controller) { task.current = null; setBusy(false) }
    }
  }

  function activate(target?:Target) {
    if (!transfer) { choose(target); return }
    const { document,phase,draft } = transfer
    if (phase === 'upload' || phase === 'extract') {
      task.current?.abort()
      task.current = null
      setBusy(false)
      setTransfer(document ? {...transfer,phase:'retry'} : undefined)
      setError(document ? 'Stopped waiting. The job may continue in the workspace.' : 'Upload cancelled.')
    } else if (phase === 'retry') {
      void addFile(undefined,transfer.target,document)
    } else if (document) {
      onReady({kind:'file',document},transfer.target,draft)
    }
  }
  const button = (target?:Target) => {
    const active = target === uploadTarget
    return <UploadButton transfer={active ? transfer : undefined}
      disabled={busy && (!active || !transfer)} activate={() => active ? activate(target) : choose(target)} />
  }

  return {
    choose, uploadTarget, button, transfer,
    busy,
    drop: (files: File[]) => {
      if (busy) return
      setTransfer(undefined)
      setUploadTarget(undefined)
      if (files.length === 1) void addFile(files[0])
      else setError('Drop one file at a time here. Use Documents to add multiple files.')
    },
    actions: <>
      {button()}
      <button ref={paste} className="button button-outline intake-paste magnet" type="button" disabled={busy} onClick={() => {
        void ensureGuest('archive').then(ok=>{if(ok){setDraft(''); setError(''); setPasteOpen(true)}})
      }}>
        <span className="magnet-content"><FileText size={17} strokeWidth={1.65} /> Paste text</span>
      </button>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{transfer &&
        (transfer.phase === 'complete' ? 'Processing complete. Review document.' : transfer.phase === 'upload' ? 'Uploading document.' :
          transfer.phase === 'extract' ? transfer.event?.message ?? 'Extracting document.' : '')}</span>
    </>,
    picker: <input type="file" data-testid="intake-file-picker" accept={demoMode ? supportedFiles : liveFiles} hidden ref={input} onChange={(event) => {
      const file = event.currentTarget.files?.[0]
      if (file) {
        setUploadTarget(requested.current)
        void addFile(file, requested.current)
      }
      event.currentTarget.value = ''
    }} />,
    message: !pasteOpen && (error || resume || (transfer?.document && !busy)) && <div className="transfer-feedback">
      {resume && !busy && <div className="actions">
        <button type="button" className="text-link" onClick={()=>void addFile(resume)}>Resume upload · {resume.name}</button>
        <button type="button" className="text-link" onClick={discardUpload}>Discard</button>
      </div>}
      {error && <p className="intake-error" role="alert"><Swap text={error}/></p>}
      {transfer?.phase === 'retry' && transfer.document && <button type="button" className="text-link" onClick={() => {
        if (transfer.document) onReady({kind:'file',document:transfer.document},transfer.target)
      }}>Open in workspace</button>}
      {transfer?.document && !busy && <button type="button" className="text-link" onClick={() => {
        setTransfer(undefined); setError(''); setUploadTarget(undefined)
      }}>Start over</button>}
    </div>,
    dialog: pasteOpen && <Dialog title="Paste your text" busy={busy} onClose={() => { setError(''); setPasteOpen(false) }}>
      <form className="paste-form" onSubmit={(event) => {
        event.preventDefault()
        const content = draft.trim()
        if (!content || busy) return
        if (demoMode) {
          setPasteOpen(false)
          onReady({ kind:'text', text:content })
          return
        }
        setBusy(true)
        setError('')
        void liveService.paste(content).then(document => {
          setPasteOpen(false)
          onReady({ kind:'file', document })
        }, problem => setError(problem instanceof Error ? problem.message : 'Could not save the pasted text.'))
          .finally(() => setBusy(false))
      }}>
        <label className="stack-field">Text to organize
          <textarea data-lenis-prevent autoFocus rows={7} maxLength={40000} value={draft} onChange={(event) => setDraft(event.target.value)}
            placeholder={'Paste text from an email, note, or document.\n\nFor example: Total: $25.00'} />
        </label>
        <div className="paste-footer"><p>{demoMode ? 'Your text stays in this browser.' :
          guestMode() ? 'Use non-sensitive text only. Guest work is temporary.' : onlineMode ? 'Use non-sensitive text only. It is saved in your private online workspace.' : 'Your text is saved by Vertix on this computer.'}</p>
          <button className="button button-primary" type="submit" disabled={!draft.trim() || busy}>{busy ? 'Saving…' : 'Continue'} <ArrowRight size={16} /></button>
        </div>
        {error && <p className="intake-error" role="alert">{error}</p>}
      </form>
    </Dialog>,
  }
}
