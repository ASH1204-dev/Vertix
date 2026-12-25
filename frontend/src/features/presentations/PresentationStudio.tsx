import {useEffect, useRef, useState} from 'react'
import {Link, useBlocker} from 'react-router-dom'
import {ArrowRight, Check, FileText, LoaderCircle, Paperclip, Plus, X} from 'lucide-react'
import {Brand} from '../../components/Brand'
import {ExperiencePicker} from '../../components/ExperiencePicker'
import {useAccount} from '../../services/account'
import {onlineMode} from '../../services/workspace'
import {analyze, design} from './generation'
import type {Input, Job, Outline} from './generation'
import {citations, defaults, languages, layouts, styles, themes} from './model'
import type {Deck, Layout, Slide} from './model'
import {Editor} from './Editor'
import './studio.css'

function Select({name,options,value,change}:{name:string;options:string[];value:string;change:(s:string)=>void}){
  return <label>{name}<select value={value} onChange={e=>change(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select></label>
}

function Configuration({input,update,videos,setVideos}:{input:Input;update:(p:Partial<Input>)=>void;videos:boolean;setVideos:(b:boolean)=>void}){
  const {file,text,brief,mode}=input
  const limit=onlineMode?3:8
  const instructions=mode==='Notes or outline'?brief.prompt:text
  const words=instructions.trim()?instructions.trim().split(/\s+/).length:0
  const patch=(values:Partial<typeof brief>)=>update({brief:{...brief,...values}})
  const [error,setError]=useState('')
  const pick=(file?:File)=>{
    if(!file)return
    if(file.size>limit*1024*1024 || !file.name.toLowerCase().endsWith('.pdf')){setError('Choose a PDF up to '+limit+' MB.');return}
    setError('')
    update({file})
  }
  return <div className="ps-source">
    <section>
      <h2>Source material</h2>
      <div className="ps-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();pick(e.dataTransfer.files[0])}}>
        <label><input className="sr-only" type="file" accept="application/pdf,.pdf" aria-label="Upload PDF"
          onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/>
          {file?<FileText/>:<Paperclip/>}<span>{file?file.name:'Upload a PDF'}<small>{file?'Replace file':'Drop a file here or browse · '+limit+' MB, 35 pages'}</small></span></label>
        {file?<button type="button" aria-label="Remove PDF" onClick={()=>update({file:undefined})}><X size={20}/></button>:<Plus size={18}/>}
      </div>
      {error&&<p role="alert">{error}</p>}
      <div className="ps-separator">{file?'Add context':'or generate from text'}</div>
      <div className="ps-tabs">{(['Topic or instructions','Notes or outline'] as const).map(m=>
        <button key={m} type="button" aria-pressed={m===mode} onClick={()=>update({mode:m})}>{m}</button>)}</div>
      <textarea aria-label="Presentation text" rows={5} maxLength={mode==='Notes or outline'?140000:16000} value={text} onChange={e=>update({text:e.target.value})}
        placeholder={mode==='Notes or outline'?'Paste lecture notes, an article or a full outline…':file?'Turn this PDF into eight slides for exam revision. Keep the formulas and simplify difficult concepts.':'Explain neural networks to first-year students in ten slides, with diagrams and practical examples.'}/>
      {(mode==='Notes or outline')&&<label>Additional instructions<textarea rows={2} maxLength={16000} value={brief.prompt} onChange={e=>patch({prompt:e.target.value})}/></label>}
      <small role={words>400?'alert':undefined}>{words} / 400 words of instructions · PDF and notes have a separate 140,000 character limit.</small>
    </section>
    <section>
      <h2>Output</h2>
      <div className="ps-output" role="group" aria-label="Output mode">
        {(['presentation','guide'] as const).map(output=><button key={output} type="button" aria-pressed={brief.output===output}
          onClick={()=>patch({output})}>{output==='guide'?'Visual study guide':'Presentation'}</button>)}
      </div>
      <small className="ps-format">{brief.output==='guide'?'Portrait chapters with explanations, examples and review questions.':'Widescreen slides with editable visuals and speaker notes.'}</small>
      <div className="ps-pair">
        <Select name="Purpose" options={['General','Academic','Exam revision','Teaching','Business','Research']} value={brief.purpose} change={purpose=>patch({purpose})}/>
        <Select name={brief.output==='guide'?'Chapters':'Slides'} options={['Automatic','5','6','8','10','11','12','15','20']} value={brief.count?String(brief.count):'Automatic'} change={s=>patch({count:Number(s)||0})}/>
        <Select name="Detail" options={['Concise','Balanced','Comprehensive']} value={brief.detail} change={detail=>patch({detail})}/>
        <Select name="Language" options={Object.keys(languages)} value={brief.language} change={language=>patch({language})}/>
      </div>
      <label>Audience<input placeholder="Who will see this?" maxLength={80} value={brief.audience} onChange={e=>patch({audience:e.target.value})}/></label>
      <Select name="Visual style" options={Object.keys(styles)} value={brief.style} change={style=>patch({style})}/>
      <div className="ps-palette">{themes[styles[brief.style]].slice(0,4).map(c=><i key={c} style={{background:c}}/>)}{styles[brief.style]}</div>
      <div className="ps-checks">
        <label><input type="checkbox" checked={brief.images} onChange={e=>patch({images:e.target.checked})}/>Images</label>
        <label><input type="checkbox" checked={brief.graphics} onChange={e=>patch({graphics:e.target.checked})}/>Diagrams and charts</label>
        <label><input type="checkbox" checked={videos} onChange={e=>setVideos(e.target.checked)}/>YouTube resources</label>
      </div>
    </section>
  </div>
}

export default function PresentationStudio(){
  const {session,recovery}=useAccount()
  const [input,setInput]=useState<Input>({mode:'Topic or instructions',text:'',brief:defaults})
  const [outline,setOutline]=useState<Outline>()
  const [initial,setInitial]=useState<Deck>()
  const [videos,setVideos]=useState(false)
  const [external,setExternal]=useState(false)
  const [consent,setConsent]=useState(false)
  const [progress,setProgress]=useState('')
  const [error,setError]=useState('')
  const running=useRef<AbortController|null>(null)
  const completed=useRef<Slide[]>([])
  const dirty=!!(input.file||input.text||initial||outline)
  const blocker=useBlocker(dirty)
  useEffect(()=>{
    if(blocker.state==='blocked'){
      if(window.confirm('Leave Presentation Studio? Unsaved work will be lost.'))blocker.proceed()
      else blocker.reset()
    }
  },[blocker])
  useEffect(()=>{
    if(!dirty)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  useEffect(()=>()=>running.current?.abort(),[])
  const busy=!!progress
  async function run(){
    if(running.current)return
    const controller=new AbortController()
    running.current=controller
    setError('')
    const job:Job={signal:controller.signal,progress:setProgress,consent}
    try{
      if(outline){
        const deck=await design(outline,input.file,videos,external,job,completed.current)
        job.signal.throwIfAborted()
        setInitial(deck)
        completed.current=[]
      }else{
        const result=await analyze(input,job)
        job.signal.throwIfAborted()
        if(/\byoutube\b/i.test(result.plan.brief.prompt)&&!/\b(?:no|without|exclude|skip)\b.*youtube/i.test(result.plan.brief.prompt))setVideos(true)
        setOutline(result)
      }
      window.scrollTo(0,0)
    }catch(e){
      if(!job.signal.aborted)setError(e instanceof Error?e.message:'Generation failed. Please retry.')
    }finally{
      running.current=null
      setProgress('')
    }
  }
  function reset(){
    if(!window.confirm('Discard this presentation and start a new one?'))return
    setInitial(undefined);setOutline(undefined);setInput({mode:'Topic or instructions',text:'',brief:defaults})
    setConsent(false);setExternal(false);setError('')
  }
  if(onlineMode&&(recovery||!session?.user.email_confirmed_at||session.user.is_anonymous))return <div className="route-loading"><Link to="/login" className="button button-primary">Sign in to Presentation Studio</Link></div>
  if(outline&&initial)return <Editor initial={initial} plan={outline.plan} consent={consent} reset={reset}/>
  const pages=new Set(outline?.plan.sections.map(s=>s.page).filter(Boolean))
  const needsTopics=videos||external
  const guide=input.brief.output==='guide'
  return <div className="ps">
    <header className="ps-top"><Link to="/" aria-label="Vertix home"><Brand/></Link><Link to="/workspace">Workspace</Link><ExperiencePicker/></header>
    <main className="ps-form">
      <h1>{outline?'Review the outline':'Presentation Studio'}</h1>
      <p>{outline?'Check each title, teaching objective and public search term before generating.':'Start with a PDF, a few words, or both. Edit the slides and download a PowerPoint or PDF.'}</p>
      <form onSubmit={e=>{e.preventDefault();void run()}}>
        <fieldset disabled={busy}>
          {!outline?<Configuration input={input} update={values=>setInput({...input,...values})} videos={videos} setVideos={setVideos}/>:<>
            {outline.plan.sections.length>0&&<details className="ps-understood"><summary><Check size={16}/> {pages.size?pages.size+' PDF pages · ':''}{outline.plan.sections.length} sections analyzed</summary>
              {outline.plan.sections.map((s,i)=><p key={i}><b>{s.page?'Page '+s.page:'Notes'}{s.ocr?' · OCR':''} · {s.concept}</b> — {s.summary}</p>)}</details>}
            <div className="ps-checks">
              {input.brief.images&&<label><input type="checkbox" checked={external} onChange={e=>setExternal(e.target.checked)}/>Search Wikimedia Commons for missing images</label>}
              <label><input type="checkbox" checked={videos} onChange={e=>setVideos(e.target.checked)}/>Find YouTube resources</label>
            </div>
            {videos&&!outline.steps.some(s=>s.topic.trim())&&<p role="alert">No public topics selected. Add one below for verified videos.</p>}
            {needsTopics&&<p>Only the public topics below go to the selected search services. Remove private terms or leave a topic blank to skip it.</p>}
            <ol className={'ps-plan'+(needsTopics?' ps-topics':'')}>{outline.steps.map((s,i)=>{
              function update(values:Partial<typeof s>){
                completed.current=completed.current.slice(0,i)
                setOutline({...outline!,steps:outline!.steps.map((old,j)=>i===j?{...old,...values}:old)})
              }
              const originalRefs=s.originalRefs??s.refs
              return <li key={i}>
                <span>{String(i+1).padStart(2,'0')}</span>
                <input required aria-label={'Slide '+(i+1)+' title'} value={s.heading} maxLength={90} onChange={e=>update({heading:e.target.value,objective:s.objective?.replace(s.heading,e.target.value)})}/>
                <select aria-label={'Slide '+(i+1)+' layout'} value={s.layout} onChange={e=>update({layout:e.target.value as Layout})}>
                  {layouts.map(l=><option key={l}>{l}</option>)}</select>
                {needsTopics&&<input aria-label={'Public topic '+(i+1)} maxLength={55} pattern={'\\p{L}[\\p{L}\\p{M}\\d]*(?:[ \\-][\\p{L}\\p{M}\\d]+){0,5}'} placeholder="Public topic" title="Use up to six words without punctuation." value={s.topic} onChange={e=>update({topic:e.target.value})}/>}
                <input className="ps-goal" aria-label={'Objective '+(i+1)} placeholder="Learning objective" maxLength={180} value={s.objective??''} onChange={e=>update({objective:e.target.value})}/>
                {pages.size>0&&<select className="ps-refs" aria-label={'Source page '+(i+1)} value={s.assignedPage??0} onChange={e=>{
                  const assignedPage=Number(e.target.value)
                  const refs=assignedPage?outline.plan.sections.flatMap((section,j)=>section.page===assignedPage?[j]:[]):originalRefs
                  update({originalRefs,assignedPage,refs})
                }}>
                  <option value="0">Auto · {citations({refs:originalRefs},outline.plan.sections)||'Overview'}</option>
                  {[...pages].map(page=><option key={page} value={page}>Page {page}</option>)}
                </select>}
              </li>
            })}</ol>
            <button type="button" className="text-link" onClick={()=>{setOutline(undefined);setError('');completed.current=[]}}>Change source or settings</button>
          </>}
          {onlineMode&&<label className="ps-agree"><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.target.checked)}/>
            <span>I have permission to share this non-sensitive material with Groq. Groq keeps usage metadata and may retain inputs or outputs for reliability or abuse investigations. <a target="_blank" rel="noreferrer" href="https://console.groq.com/docs/your-data">Data policy</a></span></label>}
        </fieldset>
        <div className="ps-submit">
          <small>{onlineMode?'Groq online':'Local AI · Ollama'} · Unsaved work disappears when you leave.</small>
          {busy&&<button type="button" className="button" onClick={()=>running.current?.abort()}>Cancel</button>}
          <button className="button button-primary" disabled={busy} type="submit">
            {busy?<><LoaderCircle size={17} className="ps-spin"/><span role="status">{progress}</span></>:
              <>{error?'Retry':outline?(guide?'Generate study guide':'Generate slides'):'Create outline'}<ArrowRight size={17}/></>}
          </button>
        </div>
        {busy&&<div className="ps-loader"/>}
        {error&&<p role="alert">{error}</p>}
      </form>
    </main>
  </div>
}
