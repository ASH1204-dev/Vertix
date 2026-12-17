import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { supabase, useAccount } from '../services/account'
import { demoMode, errorMessage, liveService, onlineMode } from '../services/workspace'
import type { Document } from '../services/contracts'
import { Panel, StatusPill } from './DocumentTools'
import { downloadFile } from './organizeText'

export function WorkspaceAccount() {
  const { session, recovery } = useAccount()
  const [message, setMessage] = useState('')
  return <div className="sidebar-footer">
    <StatusPill>{demoMode ? 'Demo mode' : onlineMode ? 'Online Mode' : 'Local Mode'}</StatusPill>
    {session && !recovery
      ? <button className="text-link" type="button" onClick={() => {
        void supabase?.auth.signOut({ scope:'local' }).then(({error}) => setMessage(error?.message ?? ''), () => setMessage('Could not sign out. Retry when connected.'))
      }}>Sign out</button>
      : <Link to="/login"><span>Sign in</span><ArrowUpRight size={14} /></Link>}
    {message && <p role="status">{message}</p>}
  </div>
}

type CloudRow = { id: string; name: string; storage_path: string; created_at: string; storage_state: string }

export function CloudLibrary({ selected }: { selected?: Document }) {
  const { session, recovery } = useAccount()
  if (!supabase) return null
  return <Panel title="Private cloud copies">
    {session && !recovery && session.user.email_confirmed_at && !session.user.is_anonymous
      ? <CloudCopies key={session.user.id} owner={session.user.id} token={session.access_token} selected={selected} />
      : <p className="muted small"><Link className="text-link" to="/login">Sign in with a confirmed email</Link> to manage your private copies.</p>}
  </Panel>
}

function CloudCopies({ owner, token, selected }: { owner: string; token: string; selected?: Document }) {
  const [copies, setCopies] = useState<CloudRow[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  const [revision, setRevision] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const client = supabase!
  const eligible = selected?.kind === 'local' && selected.mimeType !== 'text/plain'

  useEffect(() => {
    const request = new AbortController()
    void client.from('documents').select('id,name,storage_path,created_at,storage_state')
      .eq('owner_id', owner)
      .order('created_at', { ascending:false }).order('id', { ascending:false })
      .range(page * 20, page * 20 + 20).abortSignal(request.signal)
      .then(({ data, error }) => {
        if (request.signal.aborted) return
        setLoading(false)
        if (error) { setMessage(error.message); return }
        setCopies(data.slice(0,20).filter((row): row is CloudRow => typeof row.storage_path === 'string'))
        setMore(data.length > 20)
      }, error => {
        if (!request.signal.aborted) { setLoading(false); setMessage(errorMessage(error, 'Could not list cloud copies.')) }
      })
    return () => request.abort()
  }, [client, owner, page, revision])

  function refresh(offset = page) {
    setLoading(true)
    setPage(offset)
    setRevision(value => value + 1)
  }

  async function removeCopy(copy: CloudRow) {
    if (busy || !window.confirm('Remove the private copy of “' + copy.name + '”?')) return
    setBusy(true)
    setMessage('')
    try {
      const mark = await client.from('documents').update({ storage_state:'deleting' }).eq('id', copy.id).eq('owner_id', owner)
      if (mark.error) throw mark.error
      const source = await client.storage.from('vertix-documents').remove([copy.storage_path])
      if (source.error) throw source.error
      const record = await client.from('documents').delete().eq('id', copy.id).eq('owner_id', owner)
      if (record.error) throw record.error
      setMessage('Private copy removed.')
      refresh(0)
    } catch (error) { setMessage(errorMessage(error, 'Could not remove the private copy. Retry to finish cleanup.')) }
    finally { setBusy(false) }
  }

  async function mutate(remove: boolean) {
    if (!eligible || !selected || busy) return
    const verb = remove ? 'Remove the private cloud copy of' : 'Upload the original file and any saved review notes for'
    if (!window.confirm(verb + ' “' + selected.name + '”?')) return
    setBusy(true)
    setMessage('')
    try {
      if (remove) await liveService.removeCloud(selected.id, token)
      else await liveService.sync(selected.id, token)
      setMessage(remove ? 'Private copy removed.' : 'File and saved reviews synced.')
      refresh(0)
    } catch (error) { setMessage(errorMessage(error, 'Cloud operation failed.')) }
    finally { setBusy(false) }
  }

  return <>
    <p className="muted small">Copies are visible only to this Supabase account. Syncing a file also copies its saved reviews.</p>
    <div className="actions">
      {eligible && <>
        <button className="button" type="button" disabled={busy} onClick={() => { void mutate(false) }}>Sync selected file</button>
        <button className="button" type="button" disabled={busy} onClick={() => { void mutate(true) }}>Remove selected cloud copy</button>
      </>}
      <button className="text-link" type="button" onClick={() => refresh()}>Refresh copies</button>
    </div>
    {loading ? <p className="small" role="status">Checking private copies…</p> :
      copies.length ? <ul className="document-list">{copies.map(copy => <li key={copy.id}>
        <button type="button" className="document-row" disabled={copy.storage_state !== 'available'} onClick={() => {
          void client.storage.from('vertix-documents').download(copy.storage_path).then(({data, error}) => {
            if (error) { setMessage(error.message); return }
            if (alive.current) downloadFile(copy.name, data)
          }, error => setMessage(errorMessage(error, 'Cloud download failed.')))
        }}><span><strong>{copy.name}</strong><small>{copy.storage_state === 'available' ? 'Download original' :
          copy.storage_state === 'pending_upload' ? 'Upload pending' : 'Removal pending'}</small></span></button>
        <button type="button" className="text-link" disabled={busy} onClick={() => { void removeCopy(copy) }}>Remove copy</button>
      </li>)}</ul> : <p className="muted small">No private copies on this page.</p>}
    {(page > 0 || more) && <div className="actions">
      <button type="button" className="text-link" disabled={loading || page === 0} onClick={() => refresh(page - 1)}>Previous page</button>
      <button type="button" className="text-link" disabled={loading || !more} onClick={() => refresh(page + 1)}>Next page</button>
    </div>}
    <p role="status" className="small">{message}</p>
  </>
}
