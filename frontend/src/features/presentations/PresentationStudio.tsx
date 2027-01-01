import {useFilm} from '../../flagship/motion'
import {Playback} from '../../flagship/Signature'
import {Breakaway} from '../../flagship/Breakaway'
import {lazy, Suspense, useEffect, useRef, useState} from 'react'
import {useBlocker, useSearchParams} from 'react-router-dom'
import {ArrowRight, Check, FileText, LoaderCircle, Paperclip, Plus, X} from 'lucide-react'
import {Masthead} from '../../components/Masthead'
import {ensureGuest, guestMode} from '../../services/guest'
import {keepBrief, recallBrief, releaseBrief} from './briefReturn'
import {StudioFolio} from './StudioFolio'
import {onlineMode} from '../../services/workspace'
import {analyze, design} from './generation'
import type {Input, Job, Outline} from './generation'
import {citations, defaults, languages, layouts, styles, themes} from './model'
import type {Deck, Layout, Slide} from './model'
import {Editor} from './Editor'
import './studio.css'
import './atelier.css'
import './atlasStudio.css'
import '../../flagship/products.css'
import '../../flagship/studio.css'
const ExampleDeck = lazy(()=>import('./ExampleDeck'))
function Select({name,options,value,change}:{name:string;options:string[];value:string;change:(s:string)=>void}){
  return <label>{name}<select value={value} onChange={e=>change(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select></label>
}
function Configuration({input,update,videos,setVideos}:{input:Input;update:(p:Partial<Input>)=>void;videos:boolean;setVideos:(b:boolean)=>void}){
  const {file,text,brief,mode}=input
  const limit=onlineMode?3:8
  const instructions=mode==='Notes or outline'?brief.prompt:text
  const source=mode==='Notes or outline'?text:''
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
      <div className="ps-material">
      <div className="ps-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();pick(e.dataTransfer.files[0])}}>
        <label><input className="sr-only" type="file" accept="application/pdf,.pdf" aria-label="Upload PDF"
          onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/>
          {file?<FileText/>:<Paperclip/>}<span>{file?file.name:'Upload a document'}<small>{file?'Replace file':'PDF · Drop here or browse · '+limit+' MB, 35 pages'}</small></span></label>
        {file?<button type="button" aria-label="Remove PDF" onClick={()=>update({file:undefined})}><X size={20}/></button>:<Plus size={18}/>}
      </div>
      {error&&<p role="alert">{error}</p>}
      </div>
      <label className="source-box">Source text
        <textarea rows={2} maxLength={140000} value={source} placeholder="Paste notes, an article or an outline…"
          onChange={e=>update(e.target.value?{mode:'Notes or outline',text:e.target.value,brief:{...brief,prompt:instructions}}:{mode:'Topic or instructions',text:instructions,brief:{...brief,prompt:''}})}/>
      </label>
      <label className="brief-box">Presentation instructions
        <textarea aria-label="Presentation text" rows={2} maxLength={16000} value={instructions}
          placeholder="Describe the topic, audience or tone…" onChange={e=>source?patch({prompt:e.target.value}):update({text:e.target.value})}/>
        {words>300&&<small role={words>400?'alert':undefined}>{words} / 400 instruction words</small>}
      </label>
    </section>
    <section className="ps-settings">
      <div className="ps-output" role="group" aria-label="Output mode">
        {(['presentation','guide'] as const).map(output=><button key={output} type="button" aria-pressed={brief.output===output}
          onClick={()=>patch({output})}><span className={'format-art '+output} aria-hidden="true"><i/><i/><i/></span>{output==='guide'?'Visual study guide':'Presentation'}</button>)}
      </div>
      <small className="ps-format">{brief.output==='guide'?'Portrait chapters with explanations, examples and review questions.':'Widescreen slides with editable visuals and speaker notes.'}</small>
      <div className="ps-pair">
        <label>Content depth<select value={brief.detail} onChange={e=>patch({detail:e.target.value})}>
          <option value="Concise">Precise</option><option>Balanced</option><option>Comprehensive</option>
        </select></label>
        <label>{brief.output==='guide'?'Chapters':'Slides'}<select value={brief.count} onChange={e=>patch({count:Number(e.target.value)})}>
          <option value={0}>Automatic</option>
          {Array.from({length:20},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
        </select></label>
      </div>
      <details className="ps-optional">
        <summary>Style, audience &amp; resources</summary>
        <div className="ps-pair">
          <Select name="Purpose" options={['General','Academic','Exam revision','Teaching','Business','Research']} value={brief.purpose} change={purpose=>patch({purpose})}/>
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
      </details>
    </section>
  </div>
}
export default function PresentationStudio(){
  const [params, setParams] = useSearchParams()
  const [sample, setSample] = useState(params.get('sample') === 'alpine')
  const [input,setInput]=useState<Input>(()=>recallBrief()?.input ?? {mode:'Topic or instructions',text:'',brief:defaults})
  useEffect(releaseBrief,[])
  const [outline,setOutline]=useState<Outline>()
  const [initial,setInitial]=useState<Deck>()
  const [videos,setVideos]=useState(()=>recallBrief()?.videos??false)
  const [external,setExternal]=useState(false)
  const [consent,setConsent]=useState(false)
  const [progress,setProgress]=useState('')
  const [error,setError]=useState('')
  const running=useRef<AbortController|null>(null)
  const completed=useRef<Slide[]>([])
  const dirty=!!(input.file||input.text||initial||outline||sample)
  const blocker=useBlocker(({currentLocation,nextLocation})=> dirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(()=>{
    if(blocker.state==='blocked'){
      if(guestMode() && !initial && !outline && !sample && !running.current &&
        ['/login','/signup','/reset-password'].includes(blocker.location.pathname)){
        keepBrief(input,videos)
        blocker.proceed()
        return
      }
      if(window.confirm('Leave Presentation Studio? Unsaved work will be lost.'))blocker.proceed()
      else blocker.reset()
    }
  },[blocker,input,videos,initial,outline,sample])
  useEffect(()=>{
    if(!dirty)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  useEffect(()=>()=>running.current?.abort(),[])
  const busy=!!progress
  const film=useFilm('breakaway',!outline&&!initial&&!sample&&!busy)
  async function run(generate=false){
    if(running.current)return
    if(!input.file&&!input.text.trim()){
      setError('Add a PDF or enter a topic, notes or instructions.')
      return
    }
    if(!await ensureGuest('studio') || running.current)return
    const controller=new AbortController()
    running.current=controller
    setError('')
    const job:Job={signal:controller.signal,progress:setProgress,consent}
    try{
      const plan=outline ?? await analyze(input,job)
      job.signal.throwIfAborted()
      if(input.brief.count && plan.steps.length!==input.brief.count)
        throw new Error('The outline did not match your requested count. Please retry.')
      const requested=/\byoutube\b/i.test(plan.plan.brief.prompt)&&!/\b(?:no|without|exclude|skip)\b.*youtube/i.test(plan.plan.brief.prompt)
      if(!outline){
        setOutline(plan)
        if(requested)setVideos(true)
      }
      // Never send generated search terms outside the app without outline review.
      if(outline || (generate && !videos && !requested && !external)){
        const deck=await design(plan,input.file,videos,external,job,completed.current)
        job.signal.throwIfAborted()
        setInitial(deck)
        completed.current=[]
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
    if (params.has('sample')) setParams({},{replace:true})
    setSample(false);setInitial(undefined);setOutline(undefined);setInput({mode:'Topic or instructions',text:'',brief:defaults})
    setConsent(false);setExternal(false);setVideos(false);setError('')
  }
  if(sample)return <Suspense fallback={<p className="route-loading" role="status">Opening sample deck…</p>}><ExampleDeck reset={reset}/></Suspense>
  if(outline&&initial)return <Editor initial={initial} plan={outline.plan} consent={consent} reset={reset}/>
  const pages=new Set(outline?.plan.sections.map(s=>s.page).filter(Boolean))
  const needsTopics=videos||external
  const guide=input.brief.output==='guide'
  return <div ref={film.rail} data-runway={film.active?'breakaway':undefined}>
    <div className={outline?'ps ps-outline':'ps launch'}>
    <Masthead/>
    <main className="ps-form" inert={film.playing}>
      <div className="studio-heading" data-format={input.brief.output}>
        <div>{outline?<><h1>Review the <i>outline</i></h1><p>Edit the titles, layouts and sources before generating.</p></>:
          <>
            <h1><span><b>Presentation</b></span> <span><i>Studio</i></span></h1>
            <p className="folio-window" aria-hidden="true"><span><StudioFolio/></span></p>
            <p className="ps-tagline"><span>Give your thinking a visual voice.</span></p>
          </>}
          {outline&&<StudioFolio/>}
        </div>
        {!outline && !busy && <button type="button" className="deck-sample" onClick={()=>{
          if (!dirty || window.confirm('Replace this brief with the synthetic Alpine lakes example?')) {
            setInput({mode:'Topic or instructions',text:'',brief:defaults})
            setSample(true)
          }
        }}><img src="/alpine.jpg" alt=""/><span>Edit sample deck<small>Alpine lakes · 4 slides</small></span></button>}
      </div>
      <form aria-label={outline?'Edit outline':'Create a presentation'} onSubmit={e=>{
        e.preventDefault()
        const button=(e.nativeEvent as SubmitEvent).submitter
        void run(button?.getAttribute('value')==='generate')
      }}>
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
          <small>Session only · Export before leaving.</small>
          {busy&&<button type="button" className="button" onClick={()=>running.current?.abort()}>Cancel</button>}
          {!outline&&!busy&&!videos&&<button className="button" type="submit" value="outline">Create outline</button>}
          <button className="button button-primary" disabled={busy} type="submit" value="generate">
            {busy?<><LoaderCircle size={17} className="ps-spin"/><span role="status">{progress}</span></>:
              <>{error?'Retry':!outline&&videos?'Create outline':guide?'Generate study guide':'Generate slides'}<ArrowRight size={17}/></>}
          </button>
        </div>
        {busy&&<div className="ps-loader"/>}
        {error&&<p role="alert">{error}</p>}
      </form>
    </main>
    {film.active&&<Breakaway finish={film.finish} bind={film.bind}/>}
    {!outline&&!busy&&<Playback state={film} name="Breakaway"/>}
  </div></div>
}
