import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, FileText, Search } from 'lucide-react'
import type { Document } from '../services/contracts'
import { demoMode } from '../services/workspace'
import { useIntake } from '../hooks/Intake'

export function Library({documents, pick, activity}:{
  documents:Document[];pick:(id:string)=>void;activity:string[]
}) {
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  const {source}=useIntake()
  const files=documents.filter(doc=>doc.kind!=='sample')
  const matches=files.filter(doc=>doc.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!status || doc.status===status)).sort((a,b)=>b.added.localeCompare(a.added))
  const options=[...new Set(files.map(doc=>doc.status))]
  return <div className="shelf">
    <div className="shelf-actions">
      <Link className="button button-primary" to="/workspace/new">{source?'Continue extraction':'New extraction'}</Link>
      <Link className="button" to="/presentations">Create presentation</Link>
      {!demoMode && <Link className="text-link" to="/workspace/history">Generated documents <ArrowUpRight size={16}/></Link>}
    </div>
    {source && <p className="shelf-current">Open in Extraction · {source.kind==='file'?source.document.name:source.kind==='example'?'Synthetic invoice':'Pasted text'}</p>}
    <section className="shelf-sources" aria-labelledby="recent-sources">
      <div className="shelf-head">
        <h2 id="recent-sources">Recent documents</h2>
        <Link to="/workspace/documents" className="text-link">All files <ArrowUpRight size={16}/></Link>
      </div>
      {files.length>0?<><div className="shelf-search">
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
        <svg viewBox="0 0 200 132" aria-hidden="true">
          <circle cx="134" cy="47" r="39" fill="#dac8b8"/>
          <path d="M10 110H190" stroke="currentColor"/>
          {['#56463b','#b3977a','#7c3c24','#9c806b','#3e3937'].map((c,i)=>
            <g key={c} transform={'translate('+(38+i*20)+' 109) rotate('+(i===4?18:0)+')'}>
              <rect y={-62-i%3*10} width="18" height={62+i%3*10} fill={c}/>
              <path d="M3 -52H15M3 -48H15M3 -10H15" stroke="#f1eee5"/>
            </g>)}
        </svg>
        <div><h3>Your library starts here.</h3>
        <p>{demoMode?'Files you preview appear here during this session.':'Open a file in Document Extraction to return to it here.'} Export presentations before leaving the editor.</p>
        <Link className="text-link" to="/#example">Explore synthetic samples <ArrowUpRight size={15}/></Link></div>
      </div>}
    </section>
    <details className="overview-activity">
      <summary>Session activity</summary>
      <ul className="timeline-list">{activity.map((item,i)=><li key={i}>{item}</li>)}</ul>
    </details>
  </div>
}
