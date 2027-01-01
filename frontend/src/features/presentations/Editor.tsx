import {useEffect, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Copy, Download, ImagePlus, Play, Plus, Redo2, RefreshCw, Trash2, Undo2, X} from 'lucide-react'
import {ensureGuest, guestMode} from '../../services/guest'
import {LightSwitch} from '../../components/LightSwitch'
import {Artboard} from './Artboard'
import {writeSlide} from './generation'
import {blockingIssue,reviewPage,validVideo} from './quality'
import {scene,checkScene} from './scene'
import type {Field} from './scene'
import {blank, layouts, movieText, themes} from './model'
import type {Deck, Layout, Plan, Slide, SlideStyle, Theme} from './model'

function diagramSource(parts:string[]){
  // Only plain labels and fixed edges, never interpret arbitrary Mermaid directives.
  const nodes=parts.map((p,i)=>'  S'+i+'["'+p.replace(/[^\p{L}\p{N} ,.+()-]/gu,' ')+ '"]')
  return ['flowchart LR', ...nodes, ...parts.slice(1).map((_,i)=>'  S'+i+' --> S'+(i+1))].join('\n')
}

function ContentFields({slide,guide,save}:{slide:Slide;guide:boolean;save:(value:Partial<Slide>)=>void}){
  return <details className="ps-fields">
    <summary>Edit content</summary>
    <form onSubmit={e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      const value=(name:string)=>String(data.get(name)||'').trim()
      const indices=[0,1,2,3].filter(i=>value('part'+i))
      const parts=indices.map(i=>value('part'+i))
      const details=indices.map(i=>value('detail'+i))
      save({heading:value('heading'),explanation:value('explanation'),notes:value('notes'),edited:true,
        parts,details,warning:'',...(guide?{question:value('question'),answer:value('answer')}:{})})
    }}>
      <label>Title<input name="heading" required defaultValue={slide.heading} maxLength={90}/></label>
      <label>Explanation<textarea name="explanation" required rows={4} maxLength={240} defaultValue={slide.explanation}/></label>
      {[0,1,2,3].map(i=><div key={i}>
        <label>Block {i+1}<input name={'part'+i} aria-label={'Block '+(i+1)} defaultValue={slide.parts[i]||''} maxLength={48}/></label>
        <textarea name={'detail'+i} aria-label={'Supporting text '+(i+1)} rows={3} maxLength={155} defaultValue={slide.details[i]||''}/>
      </div>)}
      <label>{guide?'Study notes':'Presenter notes'}<textarea name="notes" defaultValue={slide.notes} maxLength={guide?430:1500} rows={4}/></label>
      {guide&&<>
        <label>Recall question<textarea name="question" defaultValue={slide.question} maxLength={130}/></label>
        <label>Answer<textarea name="answer" defaultValue={slide.answer} maxLength={180}/></label>
      </>}
      <button className="button button-primary">Apply changes</button>
    </form>
  </details>
}

type Props={initial:Deck;plan:Plan;consent:boolean;reset:()=>void}
type Snapshot={deck:Deck;index:number}
export function Editor({initial,plan,consent,reset}:Props){
  const sample=initial.synthetic
  const inspectButton=useRef<HTMLButtonElement>(null)
  const properties=useRef<HTMLElement>(null)
  const [frame,setFrame]=useState<Snapshot>({deck:initial,index:0})
  const [past,setPast]=useState<Snapshot[]>([])
  const [future,setFuture]=useState<Snapshot[]>([])
  const [field,setField]=useState<Field>()
  const [direction,setDirection]=useState('')
  const [busy,setBusy]=useState('')
  const [message,setMessage]=useState('')
  const [show,setShow]=useState(false)
  const [inspector,setInspector]=useState(false)
  useEffect(()=>{
    if(inspector && window.matchMedia('(max-width:960px)').matches){
      properties.current?.focus({preventScroll:true})
      properties.current?.scrollIntoView({block:'start'})
    }
  },[inspector])
  const [rail,setRail]=useState(true)
  const [scope,setScope]=useState('This slide')
  const [targets,setTargets]=useState<number[]>([])
  const abort=useRef<AbortController|null>(null)
  const stage=useRef<HTMLDivElement>(null)
  const {deck,index}=frame
  const {slides}=deck
  const s=slides[index]
  const count=slides.length
  const preview=scope==='Selected slides'?slides[targets[0]]:s
  const style={theme:deck.theme,font:deck.font,accent:deck.accent,...(scope==='Entire presentation'?{}:preview?.design)}
  function applyStyle(values:Partial<SlideStyle>){
    if(scope==='Entire presentation'){
      const next=slides.map(item=>{
        const design={...item.design}
        for(const key of Object.keys(values) as (keyof SlideStyle)[])delete design[key]
        return {...item,design}
      })
      commit({...values,slides:next})
    }else {
      const indices=scope==='This slide'?[index]:targets
      commit({slides:slides.map((item,i)=>indices.includes(i)?{...item,design:{...item.design,...values}}:item)})
    }
  }
  const sections=plan.sections
  const art=scene(deck,s,index,sections)
  const issue=blockingIssue(s)||checkScene(art)||s.warning||reviewPage(deck,index,sections)
  const editing=art.items.find(i=>i.kind==='label'&&i.field&&i.field===field)
  function valueOf(key:Field){
    if(key.startsWith('part'))return s.parts[Number(key.slice(4))]||''
    if(key.startsWith('detail'))return s.details[Number(key.slice(6))]||''
    return s[key as 'heading'|'explanation'|'equation'|'notes'|'question'|'answer']||''
  }
  const selected=field?valueOf(field):''
  const [draft,setDraft]=useState('')
  function commit(changes:Partial<Deck>,at=index){
    if(changes.slides && changes.slides.length!==count)setTargets([])
    setPast(old=>[...old.slice(-31),frame])
    setFuture([])
    setFrame({deck:{...deck,...changes},index:at})
    setMessage('')
    setField(undefined)
  }
  function update(changes:Partial<Slide>){
    commit({slides:slides.map((item,i)=>i===index?{...item,...changes}:item)})
  }
  function go(i:number){
    setField(undefined);setMessage('');setDirection('')
    setFrame({...frame,index:Math.max(0,Math.min(count-1,i))})
  }
  function move(i:number){
    const next=[...slides]
    setTargets([])
    next.splice(index,1);next.splice(i,0,s)
    commit({slides:next},i)
  }
  function insert(item:Slide){
    const next=[...slides];next.splice(index+1,0,item)
    commit({slides:next},index+1)
  }
  function undo(){
    if(!past.length)return
    setTargets([])
    setFuture([frame,...future]);setFrame(past[past.length-1]);setPast(past.slice(0,-1));setField(undefined)
  }
  function redo(){
    if(!future.length)return
    setTargets([])
    setPast([...past,frame]);setFrame(future[0]);setFuture(future.slice(1));setField(undefined)
  }
  function close(){
    setShow(false)
    if(document.fullscreenElement)void document.exitFullscreen()
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(busy || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!show){e.preventDefault();if(e.shiftKey)redo();else undo()}
      else if(['ArrowRight','PageDown','ArrowDown'].includes(e.key)){e.preventDefault();go(index+1)}
      else if(['ArrowLeft','PageUp','ArrowUp'].includes(e.key)){e.preventDefault();go(index-1)}
      else if(e.key==='Escape'&&show)close()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  useEffect(()=>{
    const onFull=()=>{if(!document.fullscreenElement)setShow(false)}
    document.addEventListener('fullscreenchange',onFull)
    return ()=>{abort.current?.abort();document.removeEventListener('fullscreenchange',onFull)}
  },[])
  useEffect(()=>{
    document.querySelector('.ps-thumbs [aria-current="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[index])
  async function run(name:string, action:(signal:AbortSignal)=>Promise<void>){
    const controller=new AbortController()
    abort.current=controller;setBusy(name);setMessage('')
    try{await action(controller.signal)}
    catch(e){if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:'Could not complete the action.')}
    finally{setBusy('');abort.current=null}
  }
  async function download(kind:'PDF'|'PPTX'){
    await run('Preparing '+kind,async signal=>{
      const exporter=await import('./export')
      const blob=await exporter.exportDeck(deck,sections,kind,signal)
      signal.throwIfAborted()
      const url=URL.createObjectURL(blob)
      const a=document.createElement('a')
      a.download=(deck.output==='guide'?'Vertix-Study-Guide.':'Vertix.')+kind.toLowerCase();a.href=url;a.click()
      window.setTimeout(()=>URL.revokeObjectURL(url),10000)
      setMessage(kind+' download started')
    })
  }
  function edit(key:Field){
    setField(key)
    setDraft(valueOf(key))
  }
  function save(){
    const text=draft.trim()
    setField(undefined)
    if(!field||!text||text===selected)return
    if(field.startsWith('part'))update({parts:s.parts.map((old,i)=>field==='part'+i?text:old),edited:true})
    else if(field.startsWith('detail'))update({details:s.parts.map((_,i)=>field==='detail'+i?text:s.details[i]||''),edited:true})
    else update({[field]:text,edited:true})
  }
  const notices=[...new Set(slides.map(item=>item.status).filter(Boolean))]
  const disabled=(l:Layout)=> (l==='Chart'&&!s.rows.length) || (l==='Equation'&&!s.equation) ||
    (['Split','Feature'].includes(l)&&!s.image) || (['Comparison','Timeline','Process','Hierarchy','Mind map','Worked example','Table','Case study'].includes(l)&&s.parts.length<2)
  return <div className={'ps ps-editor'+(deck.output==='guide'?' ps-portrait':'')}>
    <header className="ps-top" inert={show}>
      <span className="mark-reserve" aria-hidden="true"/>
      <button onClick={reset}>New presentation</button>
      <LightSwitch/>
      <Link className="editor-library" to={guestMode()?'/login?product=studio':'/workspace'}>{guestMode()?'Sign in':'Workspace'}</Link>
      <div className="ps-tools">
        <button className="icon-button" disabled={!!busy||!past.length} aria-label="Undo" onClick={undo}><Undo2 size={16}/></button>
        <button className="icon-button" disabled={!!busy||!future.length} aria-label="Redo" onClick={redo}><Redo2 size={16}/></button>
        <button className="button" disabled={!!busy} onClick={()=>{setShow(true);void stage.current?.requestFullscreen?.().catch(()=>{})}}><Play size={14}/>Present</button>
        {(['PPTX','PDF'] as const).map(k=><button key={k} className={'button '+(k==='PPTX'?'button-primary':'')} disabled={!!busy} onClick={()=>void download(k)}><Download size={15}/>{k}</button>)}
      </div>
    </header>
    <div className="ps-bar" role="status">{busy?<>{busy}<button onClick={()=>abort.current?.abort()}>Cancel</button></>:message||<>
      <Check size={15}/>{sample?'Synthetic example · ':''}{count} {deck.output==='guide'?'chapters':'slides'} · Session only {notices.length>0?' · '+notices.join(' · '):''}</>}</div>
    <main className="ps-grid" data-rail={rail} data-inspector={inspector} aria-busy={!!busy}>
      <aside className="ps-rail" id="slides" hidden={!rail} inert={!!busy||show}>
        <div className="ps-toolbar"><b>Slides</b><button aria-label="Add slide" disabled={count>=24} onClick={()=>insert(blank())}><Plus size={18}/></button></div>
        <div className="ps-thumbs">{slides.map((item,i)=>
          <button key={i} aria-current={i===index} aria-label={'Slide '+(i+1)+' '+item.heading} onClick={()=>go(i)}>
            <span>{i+1}</span><Artboard miniature art={scene(deck,item,i,sections)}/></button>)}</div>
      </aside>
      <div className="ps-center">
        <div className="ps-toolbar" inert={!!busy||show}>
          <button className="ps-toggle" aria-expanded={rail} aria-controls="slides" onClick={()=>setRail(!rail)}>Slides</button>
          <span>{index+1} / {count}</span>
          <button ref={inspectButton} className="ps-toggle" aria-expanded={inspector} aria-controls="inspector" onClick={()=>setInspector(!inspector)}>Edit &amp; design</button>
          <button aria-label="Move up" disabled={!index} onClick={()=>move(index-1)}><ArrowUp size={17}/></button>
          <button aria-label="Move down" disabled={index===count-1} onClick={()=>move(index+1)}><ArrowDown size={17}/></button>
          <button aria-label="Duplicate slide" disabled={count>=24} onClick={()=>insert({...s})}><Copy size={16}/></button>
          <button aria-label="Delete slide" disabled={count===1} onClick={()=>commit({slides:slides.filter((_,i)=>i!==index)},Math.min(index,count-2))}><Trash2 size={17}/></button>
        </div>
        <div ref={stage} className={'ps-stage'+(show?' ps-show':'')} inert={!!busy}>
          <div className="ps-paper" key={index}>
            <Artboard art={art} edit={show?undefined:edit}/>
            {editing&&editing.kind==='label'&&!show&&<textarea className="ps-direct" autoFocus aria-label="Edit slide text"
              style={{left:editing.x/12.8+'%',top:editing.y*100/art.height+'%',width:editing.w/12.8+'%',height:editing.h*100/art.height+'%',fontFamily:editing.font,fontSize:editing.size/12.8+'cqw'}}
              value={draft} maxLength={field==='heading'?90:field==='explanation'?240:field==='equation'?135:field==='notes'?600:field?.startsWith('part')?48:180}
              onChange={e=>setDraft(e.target.value)} onBlur={save}
              onKeyDown={e=>{if(e.key==='Escape')setField(undefined);if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();save()}}}/>}
          </div>
          {show&&<div className="ps-playback">
            <button aria-label="Previous slide" disabled={!index} onClick={()=>go(index-1)}><ArrowLeft/></button>
            {index+1} / {count}
            <button aria-label="Next slide" disabled={index===count-1} onClick={()=>go(index+1)}><ArrowRight/></button>
            <button aria-label="Exit presentation" onClick={close}><X/></button>
          </div>}
        </div>
        <div className="ps-notes" inert={show||!!busy}>
          <details><summary>Speaker notes</summary><textarea aria-label="Speaker notes" rows={3} key={index+s.notes} maxLength={1500} defaultValue={s.notes}
            onBlur={e=>{if(e.target.value!==s.notes)update({notes:e.target.value})}}/></details>
          <small>Select text on the slide to edit. Use the arrow keys to navigate.</small>
        </div>
      </div>
      <aside ref={properties} tabIndex={-1} aria-label="Slide properties" id="inspector" className="ps-props" hidden={!inspector} inert={show||!!busy}>
        <button className="ps-return text-link" onClick={()=>{
          setInspector(false)
          inspectButton.current?.focus()
          inspectButton.current?.scrollIntoView({block:'center'})
        }}><ArrowLeft size={16}/> Back to slide</button>
        <h2>Slide {index+1}</h2>
        <p className="slide-context">{s.layout} · {s.heading}</p>
        {issue&&<p className="ps-warning" role="alert">{issue}</p>}
        {s.objective&&<p>{s.objective}</p>}
        <ContentFields key={index+'-'+JSON.stringify([s.heading,s.explanation,s.parts,s.details,s.notes,s.question,s.answer])} slide={s} guide={deck.output==='guide'} save={update}/>
        <label>Apply design to<select value={scope} onChange={e=>{setScope(e.target.value);setTargets([index])}}>
          <option>This slide</option><option>Selected slides</option><option>Entire presentation</option>
        </select></label>
        {scope==='Selected slides'&&<div className="ps-targets">{slides.map((_,i)=>
          <label key={i}><input type="checkbox" checked={targets.includes(i)} aria-label={'Include slide '+(i+1)}
            onChange={e=>setTargets(e.target.checked?[...targets,i]:targets.filter(t=>t!==i))}/>{i+1}</label>)}</div>}
        <fieldset disabled={scope==='Selected slides'&&!targets.length}>
        <label>Theme<select value={style.theme} onChange={e=>applyStyle({theme:e.target.value as Theme,accent:'',font:''})}>
          {Object.keys(themes).map(t=><option key={t}>{t}</option>)}</select></label>
        <div className="ps-type"><label>Typeface<select value={style.font} onChange={e=>applyStyle({font:e.target.value})}>
          <option value="">Theme default</option>{['Georgia','Arial','Consolas','Verdana'].map(f=><option key={f}>{f}</option>)}</select></label>
          <label>Accent<input type="color" value={style.accent||themes[style.theme][2]} onChange={e=>applyStyle({accent:e.target.value})}/></label></div>
        </fieldset>
        <p className="ps-scope-note">Layout, content and media affect slide {index+1} only.</p>
        <label>Layout<select value={s.layout} onChange={e=>update({layout:e.target.value as Layout,figure:undefined})}>
          {layouts.map(l=><option key={l} disabled={disabled(l)}>{l}</option>)}</select></label>
        <label className="button"><ImagePlus size={16}/>{s.image?'Replace image':'Add image'}
          <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={e=>{
            const file=e.target.files?.[0];e.target.value=''
            if(file)void run('Reading image',async signal=>{
              const image=await (await import('./pictures')).replacement(file)
              signal.throwIfAborted()
              update({image,figure:undefined,layout:['Feature','Opening'].includes(s.layout)?s.layout:'Split'})
            })
          }}/></label>
        {s.image&&<button className="text-link" onClick={()=>update({image:null,layout:'Concept'})}>Remove image</button>}
        {s.parts.length>=2&&<button className="text-link" onClick={()=>void run('Copying diagram',async()=>{
            await navigator.clipboard.writeText(diagramSource(s.parts));setMessage('Mermaid diagram copied')
          })}>Copy Mermaid diagram</button>}
        <details open><summary>Source references</summary>
          {s.refs.length===0?<p>{sample?'Synthetic example':s.edited?'User content':'AI explanation'} · No source attached</p>:s.refs.map(i=>
            <p key={i}><strong>{sections[i].page?'PDF p. '+sections[i].page:'Pasted notes'}{sections[i].ocr?' · OCR':''}</strong><br/>{sections[i].text}</p>)}
          {s.image?.url&&<a href={s.image.url} target="_blank" rel="noreferrer">{s.image.credit}</a>}
        </details>
        {s.video&&validVideo(s.video.url)&&<details open><summary>Further learning</summary><a href={s.video.url} target="_blank" className="ps-media" rel="noreferrer">{s.video.thumbnail&&<img src={s.video.thumbnail} alt="" referrerPolicy="no-referrer"/>}{movieText(s.video)}</a></details>}
        {!sample&&<><label>Revise with AI<input maxLength={160} value={direction} onChange={e=>setDirection(e.target.value)} placeholder="Use a simpler example"/></label>
        <button className="button" onClick={()=>void run('Regenerating slide',async signal=>{
          if(!await ensureGuest('studio') || signal.aborted)return
          const next=await writeSlide(plan,s,{signal,consent,progress:setBusy},direction)
          signal.throwIfAborted();update({...next,edited:false});setDirection('')
        })}><RefreshCw size={15}/>Regenerate slide</button></>}
      </aside>
    </main>
  </div>
}
