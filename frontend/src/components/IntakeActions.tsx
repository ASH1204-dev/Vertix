import { useRef, useState } from 'react'
import { ArrowRight, FileText, Upload } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { InputSource } from '../hooks/Intake'
import { supportedFiles } from '../services/validation'
import { demoMode, liveFiles, liveService, onlineMode, uploadService } from '../services/workspace'
import { onlineIdentity } from '../services/onlineSession'
import { Dialog } from './Dialog'

export function useIntakeActions(onReady: (source: InputSource) => void) {
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function canAdd() {
    if (!onlineMode || onlineIdentity()) return true
    void navigate('/login')
    return false
  }

  function choose() {
    if (canAdd()) input.current?.click()
  }

  async function addFile(file?: File) {
    if (!file || busy || !canAdd()) return
    setBusy(true)
    setError('')
    try {
      const document = await uploadService.upload(file)
      onReady({ kind: 'file', document })
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'This document could not be opened.')
    } finally { setBusy(false) }
  }

  return {
    choose,
    busy,
    drop: (files: File[]) => {
      if (files.length === 1) void addFile(files[0])
      else setError('Drop one file at a time here. Use Documents to add multiple files.')
    },
    actions: <>
      <button className="button button-primary intake-upload" type="button" disabled={busy} onClick={choose}>
        <Upload size={18} strokeWidth={1.65} /> {busy ? 'Opening document…' : 'Upload document'}
      </button>
      <button className="button button-outline intake-paste" type="button" onClick={() => {
        if (canAdd()) { setDraft(''); setError(''); setPasteOpen(true) }
      }}>
        <FileText size={17} strokeWidth={1.65} /> Paste text
      </button>
    </>,
    picker: <input type="file" data-testid="intake-file-picker" accept={demoMode ? supportedFiles : liveFiles} hidden ref={input} onChange={(event) => {
      void addFile(event.currentTarget.files?.[0])
      event.currentTarget.value = ''
    }} />,
    message: !pasteOpen && error && <p className="intake-error" role="alert">{error}</p>,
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
          onlineMode ? 'Use non-sensitive text only. It is saved in your private online workspace.' : 'Your text is saved by Vertix on this computer.'}</p>
          <button className="button button-primary" type="submit" disabled={!draft.trim() || busy}>{busy ? 'Saving…' : 'Continue'} <ArrowRight size={16} /></button>
        </div>
        {error && <p className="intake-error" role="alert">{error}</p>}
      </form>
    </Dialog>,
  }
}
