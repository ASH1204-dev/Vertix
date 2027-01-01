import {blockingIssue,reviewPage} from './quality'
import {lecture,writeGroup} from './lesson'
import {alignOutline,headedNotes,instruction,refine} from './story'
import { checkScene, scene } from './scene'
import { liveService } from '../../services/workspace'
import { languages, stepOf, styles } from './model'
import type { Block,Brief, Deck, Passage, Picture, Plan, Resources, Section, Slide, Step } from './model'

export type Job = { signal:AbortSignal; consent:boolean; progress:(message:string)=>void }
type Mode = 'Topic or instructions' | 'Notes or outline'
export type Input = {mode:Mode; text:string; file?:File; brief:Brief}
export type Outline = {plan:Plan; steps:(Step & {assignedPage?:number; originalRefs?:number[]})[]}
export async function analyze(input:Input, {signal,consent,progress}:Job):Promise<Outline>{
  const {text,file,mode}=input
  const brief={...input.brief}
  const sections:Section[]=[]
  const source=mode==='Notes or outline'
  if(!file&&!text.trim())throw new Error('Add a PDF or enter a topic, notes or instructions.')
  if(!source)brief.prompt=text
  if(brief.prompt.trim().split(/\s+/).length>400||brief.prompt.length>16000)throw new Error('Use up to 400 words for instructions. Paste longer material under Notes or outline.')
  const parts:Passage[]=[]
  if(file){
    progress('Reading PDF and checking for scanned pages')
    parts.push(...await liveService.presentation<Passage[]>('pdf',file,signal,consent))
  }
  if(source&&text.trim()){
    progress('Reading notes')
    parts.push(...await liveService.presentation<Passage[]>('notes',{text},signal,consent))
  }
  if(parts.length>190 || parts.reduce((n,p)=>n+p.text.length,0)>140000)throw new Error('Reduce the combined source to 140,000 characters and 190 sections.')
  const chapters=source&&!file?lecture(text,brief):undefined
  if(chapters)return chapters
  const structured=source&&!file&&parts.length>=1&&brief.language==='English'&&!/reorder|reverse order|custom outline|translate/i.test(brief.prompt)
    ? headedNotes(text,brief.count):undefined
  if(structured)sections.push(...structured)
  const digests=new Map<string,Section>()
  if(!structured)for(const [i,p] of parts.entries()){
    progress('Understanding concepts · section '+(i+1)+' of '+parts.length)
    const section=digests.get(p.text)??await liveService.presentation<Section>('understand',p,signal,consent)
    digests.set(p.text,section)
    sections.push({...section,...p})
  }
  const plan={brief,sections}
  progress('Organizing topics and learning objectives')
  const steps=await liveService.presentation<Step[]>('outline',plan,signal,consent)
  return {plan,steps:structured&&steps.length===structured.length?alignOutline(brief,steps,sections):steps}
}

export async function writeSlide(plan:Plan,step:Step,job:Job,direction='',previous:string[]=[]){
  type Draft=Slide & {blocks?:Block[];visual?:Pick<Slide,'equation'|'rows'>}
  const sections=step.refs.map(i=>plan.sections[i])
  const draft=await liveService.presentation<Draft>('compose',{brief:plan.brief,sections,
    step:{...stepOf(step),refs:sections.map((_,i)=>i)},direction:direction||instruction(step,plan.brief),previous},job.signal,job.consent)
  const slide={...draft,refs:step.refs,parts:draft.blocks?.map(b=>b.label)??draft.parts,details:draft.blocks?.map(b=>b.detail)??[],
    equation:draft.visual?.equation??draft.equation,rows:draft.visual?.rows??draft.rows??[]}
  return direction?slide:refine(slide,sections,plan.brief,previous)
}

export async function design(outline:Outline,file:File|undefined,videos:boolean,external:boolean,job:Job,
    completed:Slide[]):Promise<Deck>{
  const {plan,steps}=outline
  const {brief,sections}=plan
  const {progress,signal,consent}=job
  if(!steps.length||steps.some(s=>!s.heading.trim()))throw new Error('Give every page a title.')
  const assigned=new Set(steps.flatMap(s=>s.refs))
  const missing=sections.findIndex((_,i)=>!assigned.has(i))
  if(missing>=0){
    const location=sections[missing].page?'PDF page '+sections[missing].page:'Notes section '+(missing+1)
    throw new Error(location+' has unassigned material. Adjust the source pages or restore Auto before generating.')
  }
  if(new Set(steps.map(s=>s.heading.trim().toLowerCase())).size<steps.length)throw new Error('Give each page a distinct title before generating.')
  while(completed.length<steps.length){
    const i=completed.length
    progress('Writing explanations · '+(i+1)+' of '+steps.length+' · '+steps[i].heading)
    if(steps[i].figure&&steps[i].layout===steps[i].figure?.layout)await writeGroup(plan,steps,job,completed)
    else completed.push(await writeSlide(plan,steps[i],job,'',completed.map(s=>s.explanation)))
  }
  progress('Preparing visuals')
  let figures=new Map<number,Picture>()
  if(file && brief.images){
    try{figures=await (await import('./pictures')).figures(file,sections,signal)}catch{signal.throwIfAborted()}
  }
  const slides=completed.map(s=>({...s}))
  const queries=new Map<string,Resources>()
  const videoLinks=new Set<string>()
  const used=new Set<number>()
  for(const slide of slides){
    const show=!slide.figure && brief.images && ['Opening','Split','Feature','Concept'].includes(slide.layout)
    if(show)for(const ref of slide.refs){
      const p=sections[ref].page
      if(figures.has(p)&&!used.has(p)){
        slide.image=figures.get(p)
        used.add(p)
        break
      }
    }
    const searchImage=external && show && !slide.image
    const topic=slide.topic.trim().replace(/\s+/g,' '),key=topic.toLowerCase().replace(/-/g,' ')
    if(topic && (searchImage || videos) && !queries.has(key)){
      progress('Finding learning resources · '+topic)
      const resources=await liveService.presentation<Resources>('resources',
        {topic,language:languages[brief.language],images:searchImage,videos},signal,consent).catch(()=>{
          signal.throwIfAborted()
          return {status:'Resource lookup unavailable'} as Resources
        })
      queries.set(key,resources)
      if(resources.video&&!videoLinks.has(resources.video.url)){
        slide.video=resources.video
        videoLinks.add(slide.video.url)
      }
      slide.status=resources.status
      if(searchImage)slide.image=resources.image
    }
    if(slide.image&&slide.layout==='Concept')slide.layout='Split'
    if(!slide.image&&['Split','Feature'].includes(slide.layout))slide.layout='Concept'
  }
  if(videos&&!slides.some(s=>s.video))slides[0].status=slides.find(s=>s.status)?.status||'No verified videos available'
  signal.throwIfAborted()
  progress('Checking coverage and designing pages')
  for(const slide of slides){
    if(!slide.explanation.trim())throw new Error('Missing explanation for '+slide.heading+'. Review the outline.')
  }
  await document.fonts.ready
  const deck:Deck={output:brief.output,theme:styles[brief.style],slides,font:'',accent:''}
  for(const [index,slide] of slides.entries()){
    const issue=blockingIssue(slide)||checkScene(scene(deck,slide,index,sections))
    const review=reviewPage(deck,index,sections)
    if(review&&!slide.warning)slide.warning=review
    if(!issue)continue
    // Only change the composition when all of its content fits the alternate
    // layout. Never discard a chart, resource, equation or photo to make it fit.
    if(!slide.figure&&!slide.image&&!slide.rows.length&&!slide.equation&&!slide.video&&slide.parts.length){
      const alternate:Slide={...slide,layout:slide.layout==='Concept'?'Comparison':'Concept'}
      if(!checkScene(scene(deck,alternate,index,sections))){
        slides[index]=alternate
        continue
      }
    }
    slide.warning=issue
  }
  return deck
}
