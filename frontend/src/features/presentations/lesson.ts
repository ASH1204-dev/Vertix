import type {Brief,Section,Layout,Step,Slide,Plan} from './model'
import {liveService} from '../../services/workspace'
import type {Job,Outline} from './generation'

type Drawing = 'opening'|'paths'|'stack'|'lookup'|'wave'|'context'|'qkv'|'attention'|'score'|'mix'|'matrix'|'heads'|'ffn'|'skip'|'mask'|'bridge'|'growth'|'sizes'|'families'|'methods'|'limits'|'review'
export type Figure = {kind:Drawing;layout:Layout;data?:number[][]}
type Leaf = {heading:string;text:string}
const bytes=(s:string)=>new TextEncoder().encode(s).length

// Read operands, never precomputed answers. The same floating point values
// drive every intermediate table, heatmap, and final weighted sum.
export function operands(source:string){
  const rows=new Map<string,number[]>()
  for(const m of source.matchAll(/^\s*(Q|K\d+|V\d+)\s*=\s*\[([^\]\n]+)\]/gmi)){
    const name=m[1].toUpperCase()
    if(rows.has(name)||!/^[-+.\d, \t]+$/.test(m[2]))return
    const v=m[2].split(',').map(n=>n.trim()?Number(n):NaN)
    if(v.length!==2||v.some(n=>!Number.isFinite(n)||Math.abs(n)>99))return
    rows.set(name,v)
  }
  const names=['Q','K1','K2','K3','V1','V2','V3']
  if(rows.size===7 && names.every(k=>rows.has(k)))return names.map(k=>rows.get(k)!)
}

export function attend(data:number[][],q=data[0]){
  const keys=data.slice(1,4),values=data.slice(4)
  const dots=keys.map(k=>k.reduce((s,n,i)=>s+n*q[i],0))
  const scores=dots.map(n=>n/Math.sqrt(q.length))
  const exp=scores.map(n=>Math.exp(n-Math.max(...scores)))
  const weights=exp.map(n=>n/exp.reduce((s,v)=>s+v,0))
  const output=values[0].map((_,j)=>weights.reduce((s,w,i)=>s+w*values[i][j],0))
  return {dots,scores,weights,output}
}

function configurations(text:string){
  const rows=['Encoder layers','Decoder layers','Model dimension','Feed-forward dimension','Attention heads','Approximate parameters']
    .map(key=>Array.from(text.matchAll(new RegExp(key+':\\s*(\\d+)','gi')),m=>Number(m[1])))
  if(rows.every(row=>row.length===2&&row.every(v=>v>0&&v<100000))&&/parameters: \d+ million/i.test(text))return rows
}

// Source-led lecture mode. Never apply this grammar to free-form prompts,
// translations, or material that lacks the underlying Transformer concepts.
export function lecture(text:string,brief:Brief):Outline|undefined{
  if(!brief.graphics||brief.language!=='English'||!['Academic','Teaching','Exam revision','Research','General'].includes(brief.purpose)
    ||/translate|reorder|reverse order|custom outline/i.test(brief.prompt)||bytes(brief.prompt)>950)return
  const [title,...raw]=text.trim().split(/^##[ \t]+/m)
  if(title.trim().includes('\n'))return
  if(!/transformer/i.test(title)||!text.includes('10000')||!text.includes('512')||!text.includes('2017')
     ||!/attention is all you need/i.test(text)||raw.length<4||raw.length>24)return
  const sections:Section[]=[],steps:Step[]=[]
  for(const section of raw){
    const [name,...lines]=section.trim().split(/\r?\n/)
    const body=lines.join('\n').trim()
    if(!body||bytes(body)>2100||name.length>90)return
    const i=sections.length
    sections.push({heading:name.trim(),concept:name.trim(),page:0,ocr:false,text:body,summary:body.split(/\n|(?<=\.) /)[0].slice(0,205)})
    function draw(kind:Drawing,layout:Layout,topic='',data?:number[][],heading=name.trim()){
      steps.push({heading,refs:[i],layout,topic,figure:{kind,layout,data}})
    }
    const h=name.toLowerCase().trim()
    if(i===0&&/introduction|overview/.test(h)&&/vaswani/i.test(body))draw('opening','Opening','',undefined,title.replace(/^#\s*/,'').split(/\s[—–]\s/)[0].trim())
    else if(/traditional|recurrent/.test(h))draw('paths','Comparison')
    else if(/transformer architecture/.test(h)&&/six|6/.test(body))draw('stack','Hierarchy','encoder decoder transformer architecture')
    else if(/embedding|tokenization/.test(h)&&/bank/.test(body))draw('lookup','Table')
    else if(/positional/.test(h)&&/sin\(/.test(body))draw('wave','Equation','positional encoding transformer')
    else if(/mask|causal/.test(h))draw('mask','Table','masked self attention')
    else if(/cross.attention/.test(h))draw('bridge','Process')
    else if(/multi.head/.test(h)&&/eight|8/.test(body)&&/64/.test(body))draw('heads','Hierarchy','multi head attention')
    else if(/query|qkv/.test(h))draw('qkv','Concept','query key value attention')
    else if(/dot.product/.test(h))draw('attention','Equation')
    else if(/numerical|worked example/.test(h)){
      const data=operands(body)
      if(!data)return
      draw('score','Worked example','',data,'From dot products to scaled scores')
      draw('mix','Worked example','',data,'From scores to a weighted sum')
      draw('matrix','Table','',data,'Reading an attention matrix')
    }else if(/self.attention/.test(h)&&/the animal did not cross the street because it was tired/i.test(body))draw('context','Concept','self attention transformer')
    else if(/feed.forward/.test(h)&&/2048/.test(body))draw('ffn','Equation')
    else if(/residual|normalization/.test(h))draw('skip','Comparison')
    else if(/complexity/.test(h)){
      const n=Array.from(body.matchAll(/([\d,]+) tokens/g),m=>[Number(m[1].replaceAll(',',''))])
      if(n.length!==4||n.some(([v])=>!Number.isInteger(v)||v<=0||v>100000))return
      draw('growth','Chart','',n)
    }else if(/configurations|base versus big/.test(h)){
      const data=configurations(body)
      if(!data)return
      draw('sizes','Table','',data)
    }else if(/research results/.test(h)&&steps.at(-1)?.figure?.kind==='sizes')steps.at(-1)!.refs.push(i)
    else if(/evolution|families/.test(h))draw('families','Comparison')
    else if(/modern improvements|optimizations/.test(h))draw('methods','Comparison')
    else if(/limitations/.test(h))draw('limits','Summary')
    else if(/conclusion|revision/.test(h))draw('review','Summary','',undefined,'Revision questions')
    else steps.push({heading:name.trim(),layout:'Concept',topic:'',refs:[i]})
  }
  if(steps.filter(s=>s.figure).length<4)return
  const requested=brief.count||Number(brief.prompt.match(/(\d+)\s*(?:slides?|chapters?)/i)?.[1])
  if(steps.some(s=>s.figure?.kind==='review')&&!['qkv','mix','mask','growth'].every(k=>steps.some(s=>s.figure?.kind===k)))return
  if(steps.some(s=>s.refs.reduce((n,i)=>n+bytes(sections[i].text),0)+bytes(brief.prompt)+bytes(brief.audience)>2880))return
  if(steps.length>24||steps.some(s=>!s.heading||s.heading.length>90)||(requested&&requested!==steps.length))return
  return {plan:{brief,sections},steps}
}

type Copy=Pick<Slide,'explanation'|'notes'|'question'|'answer'>
export async function writeGroup(plan:Plan,steps:Step[],job:Job,completed:Slide[]){
  const topics:Leaf[]=[]
  for(const step of steps.slice(completed.length,completed.length+4)){
    if(!step.figure||step.layout!==step.figure.layout)break
    const text=step.refs.map(i=>plan.sections[i].text).join('\n')
    const topic={heading:step.heading,text}
    if(bytes(text)>2900)break
    if(bytes(JSON.stringify([...topics,topic]))+bytes(plan.brief.prompt)+bytes(plan.brief.audience)>3240)break
    topics.push(topic)
  }
  if(!topics.length)throw new Error('Shorten this chapter or the instructions to fit the context.')
  // A schema rejection on long chapters must not waste earlier batches.
  const request=(group:Leaf[])=>liveService.presentation<Copy[]>('chapters',{brief:plan.brief,topics:group},job.signal,job.consent)
  let pages:Copy[]
  try{pages=await request(topics)}
  catch(error){
    if(topics.length<2||!(error instanceof Error)||!('status' in error)||error.status!==502)throw error
    const half=Math.ceil(topics.length/2)
    pages=[...await request(topics.slice(0,half)),...await request(topics.slice(half))]
  }
  if(pages.length!==topics.length)throw new Error('Incomplete lesson. Retry generation.')
  for(const page of pages){
    const step=steps[completed.length]
    const evidence=step.refs.map(i=>{
      const {page,text,ocr}=plan.sections[i]
      const quote=text.split(/\n|(?<=\.) /).find(v=>v.length>=12&&v.length<=210)??text.slice(0,210)
      return {page,quote,ocr}
    })
    const review=step.figure?.kind==='review'
    const questions=review?completed.filter(s=>s.question&&['qkv','mix','mask','growth'].includes(s.figure?.kind??'')):[]
    completed.push({...step,...page,evidence,provenance:'Source summary',equation:'',rows:[],
      parts:questions.map((_,i)=>'Question '+(i+1)),details:questions.map(s=>s.question!),
      notes:review&&plan.brief.output!=='guide'?questions.map(s=>s.answer).join('\n'):page.notes})
  }
}
