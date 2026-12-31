import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, FileText, Search, ScanText, Presentation, FileStack } from 'lucide-react'
import { draftStatusLabels, type Document, type DraftSummary } from '../services/contracts'
import { demoMode, errorMessage, liveService } from '../services/workspace'
import { useIntake } from '../hooks/Intake'

function RecentDrafts() {
  const [items,setItems] = useState<DraftSummary[]>()
  const [error,setError] = useState('')
  useEffect(()=>{
    const request = new AbortController()
    void liveService.listDrafts('', '', 'modified', 0, request.signal).then(result=>{
      if (!request.signal.aborted) setItems(result.items.slice(0,5))
    }, reason=>{
      if (!request.signal.aborted) setError(errorMessage(reason, 'Could not load saved drafts.'))
    })
    return ()=>request.abort()
  },[])
  if (error) return <p role="alert">{error}</p>
  if (!items) return <p role="status">Loading drafts…</p>
  if (!items.length) return <p className="empty-state">No saved drafts yet. <Link to="/workspace/transform" className="text-link">Create a document</Link></p>
  return <ul>{items.map(entry=><li key={entry.id}>
    <Link className="shelf-item" to={'/workspace/transform?draft='+entry.id}>
      <FileStack size={19}/><strong>{entry.name}</strong>
      <span>{draftStatusLabels[entry.status]}</span>
      <time dateTime={entry.modified_at}>{new Date(entry.modified_at).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</time>
    </Link>
  </li>)}</ul>
}

export function Library({documents, pick, activity}:{
  documents:Document[];pick:(id:string)=>void;activity:string[]
}) {
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  const [drafts,setDrafts]=useState(false)
  const {source}=useIntake()
  const files=documents.filter(doc=>doc.kind!=='sample')
  const matches=files.filter(doc=>doc.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!status || doc.status===status)).sort((a,b)=>b.added.localeCompare(a.added))
  const options=[...new Set(files.map(doc=>doc.status))]
  return <div className="shelf">
    <h1>Workspace</h1>
    <div className="shelf-actions">
      <Link to="/workspace/new">
        <ScanText size={26}/><span><strong>{source?'Continue extraction':'New extraction'}</strong>
          <small>Open a file or paste text</small></span>
      </Link>
      <Link to="/presentations">
        <Presentation size={26}/><span><strong>Create presentation</strong><small>Slides or a study guide</small></span>
      </Link>
      {!demoMode && <Link to="/workspace/transform"><FileStack size={26}/><span><strong>Transform a document</strong><small>Build an editable draft</small></span></Link>}
    </div>
    {source && <p className="shelf-current">Open in Extraction · {source.kind==='file'?source.document.name:source.kind==='example'?'Synthetic invoice':'Pasted text'}</p>}
    <section className="shelf-sources" aria-labelledby="recent-sources">
      <div className="shelf-head">
        <h2 id="recent-sources">{drafts?'Recent drafts':'Recent documents'}</h2>
        {!demoMode && <div role="group" aria-label="Recent work" className="segmented">
          <button type="button" aria-pressed={!drafts} onClick={()=>setDrafts(false)}>Sources</button>
          <button type="button" aria-pressed={drafts} onClick={()=>setDrafts(true)}>Saved drafts</button>
        </div>}
        <Link to={drafts?'/workspace/history':'/workspace/documents'} className="text-link">{drafts?'Full history':'All files'} <ArrowUpRight size={16}/></Link>
      </div>
      {drafts?<RecentDrafts/>:files.length>0?<><div className="shelf-search">
        <label><Search size={16}/><input type="search" aria-label="Find recent documents" placeholder="Find a file" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <select value={status} aria-label="Document status" onChange={e=>setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {options.map(s=><option key={s}>{s}</option>)}
        </select>
      </div>
      {matches.length?<ul>{matches.slice(0,8).map(doc=><li key={doc.id}>
        <Link to="/workspace/documents" className="shelf-item" onClick={()=>pick(doc.id)}>
          <FileText size={19}/><strong>{doc.name}</strong><span>{doc.status}</span>
          <time dateTime={doc.added}>{new Date(doc.added).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</time>
        </Link>
        <Link className="text-link" to="/workspace/extraction" onClick={()=>pick(doc.id)} aria-label={'Details for '+doc.name}>Details</Link>
      </li>)}</ul>:<p className="empty-state">No matches. <button type="button" className="text-link" onClick={()=>{setQuery('');setStatus('')}}>Clear filters</button></p>}</>
      :<div className="shelf-empty">
        <div className="shelf-folder" aria-hidden="true"><i/><i/></div>
        <div><h3>No documents yet</h3>
        <p>{demoMode?'Files you preview appear here during this session.':'Open a file in Document Extraction to return to it here.'}</p>
        <Link className="text-link" to="/workspace/new?sample=report">Review a sample report <ArrowUpRight size={15}/></Link></div>
      </div>}
    </section>
    <section className="shelf-studio">
      <img alt="" src="/alpine.jpg"/>
      <div><h2>Presentations</h2><p>Decks stay in the editor until you leave. Export a PowerPoint or PDF to keep a copy.</p></div>
      <Link to="/presentations?sample=alpine" className="text-link">Edit sample deck <ArrowUpRight size={16}/></Link>
    </section>
    <details className="overview-activity">
      <summary>Session activity</summary>
      <ul className="timeline-list">{activity.map((item,i)=><li key={i}>{item}</li>)}</ul>
    </details>
  </div>
}
