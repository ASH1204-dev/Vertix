import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Paperclip, X } from 'lucide-react'
import { Slides } from './Artwork'
import { defaults } from '../src/features/presentations/model'
import type { Deck, Plan } from '../src/features/presentations/model'
import { analyze, design } from '../src/features/presentations/generation'
import { Editor } from '../src/features/presentations/Editor'
import '../src/features/presentations/studio.css'
import { onlineMode } from '../src/services/workspace'

export default function Studio() {
  const [file, setFile] = useState<File>()
  const [depth,setDepth] = useState('Precise')
  const [progress,setProgress] = useState('')
  const [error,setError] = useState('')
  const [result,setResult] = useState<{deck:Deck,plan:Plan}>()
  const task = useRef<AbortController | null>(null)
  useEffect(()=>()=>task.current?.abort(),[])
  async function generate(form:HTMLFormElement){
    if(task.current)return
    const data=new FormData(form)
    const text=String(data.get('source')).trim()
    const prompt=String(data.get('instructions')).trim()
    if(!file && !text && !prompt) return setError('Add a PDF, notes or a topic.')
    if(file && (file.size>8*1024*1024 || !file.name.toLowerCase().endsWith('.pdf')))return setError('Choose a PDF up to 8 MB.')
    if(onlineMode)return setError('This preview supports local processing only.')
    const controller=new AbortController()
    task.current=controller
    setError('')
    const job={signal:controller.signal,consent:false,progress:setProgress}
    const brief={...defaults,prompt,count:Number(data.get('count')),detail:depth==='Precise'?'Concise':depth}
    try {
      const outline=await analyze({mode:'Notes or outline',file,text,brief},job)
      const deck=await design(outline,file,false,false,job,[])
      if(!controller.signal.aborted)setResult({deck,plan:outline.plan})
    }catch(e){
      if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Try again with a shorter source.')
    }finally{
      if(task.current===controller){task.current=null;setProgress('')}
    }
  }
  if(result)return <Editor initial={result.deck} plan={result.plan} consent={false} reset={()=>setResult(undefined)}/>
  return <main className="atelier">
    <div className="desk-light"><Slides/></div>
    <form onSubmit={e=>{e.preventDefault();void generate(e.currentTarget)}}>
      <h1>Presentation<br/><em>Studio</em></h1>
      <fieldset disabled={!!progress}>
        <label className="file-label"><Paperclip size={17}/>{file?.name || 'Choose PDF'}
          <input type="file" aria-label="Choose PDF" accept=".pdf,application/pdf" onChange={e=>{setFile(e.target.files?.[0]);e.target.value=''}}/>
        </label>
        {file && <button type="button" aria-label="Remove PDF" onClick={()=>setFile(undefined)}><X size={18}/></button>}
        <textarea name="source" aria-label="Source text" rows={3} placeholder="Or paste your notes here…" maxLength={140000}/>
        <label>Instructions<textarea rows={2} name="instructions" placeholder="Explain the main ideas to a first-year class…" maxLength={16000}/></label>
        <div className="options">
          <div role="group" aria-label="Content depth" data-depth={depth}>
            {['Precise','Comprehensive'].map(d=><button type="button" key={d} aria-pressed={depth===d} onClick={()=>setDepth(d)}>{d}</button>)}
          </div>
          <label>Slides <select name="count" defaultValue="8">{[5,6,8,10,12,15,20].map(n=><option key={n}>{n}</option>)}</select></label>
        </div>
        <button className="make" type="submit">{progress?'Generating…':'Generate presentation'}<ArrowRight size={18}/></button>
      </fieldset>
      {progress && <div role="status">{progress} <button type="button" onClick={()=>task.current?.abort()}>Cancel</button></div>}
      {error && <p role="alert">{error}</p>}
    </form>
  </main>
}
