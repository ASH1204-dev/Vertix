import {brokenFigure,validVideo} from './quality'
import {renderLesson} from './lectureArt'
import {validSeries} from './story'
import { plain, citations, movieText, themes } from './model'
import type { Deck, Section, Slide } from './model'

export type Field = 'heading' | 'explanation' | 'equation' | 'notes' | 'question' | 'answer' | `part${number}` | `detail${number}`
type Box = {x:number;y:number;w:number;h:number}
export type Label = Box & {kind:'label';lines:string[];size:number;font:string;color:string;bold:boolean;field?:Field;url?:string}
export type Shape = Box & {kind:'rect'|'ellipse';color:string}
export type Photo = Box & {kind:'photo';data:string;alt:string}
export type Stroke = Box & {kind:'stroke';points:[number,number][];color:string;weight:number}
export type Item = Label | Shape | Photo | Stroke
export type Scene = {height:number;background:string;items:Item[]}
let measure: CanvasRenderingContext2D | null
function wrap(text:string, font:string, width:number, preserveWords:boolean){
  measure ??= document.createElement('canvas').getContext('2d')
  const ctx = measure!
  ctx.font = font
  const lines:string[] = []
  for (const paragraph of text.trim().split('\n')) {
    let current = ''
    for (let word of paragraph.split(/\s+/)) {
      const next = current ? current + ' ' + word : word
      if(ctx.measureText(next).width <= width){ current = next; continue }
      // Keep compound words legible in narrow example columns.
      if(ctx.measureText(word).width>width && word.includes('-')){
        const prefix=word.slice(0,word.indexOf('-')+1)
        const candidate=current?current+' '+prefix:prefix
        if(ctx.measureText(candidate).width<=width){
          current=candidate
          word=word.slice(prefix.length)
        }else if(ctx.measureText(prefix).width<=width){
          if(current)lines.push(current)
          current=prefix
          word=word.slice(prefix.length)
        }
      }
      // Try a smaller readable type size before splitting an ordinary word.
      if(preserveWords && /\p{Script=Latin}/u.test(word) && ctx.measureText(word).width>width)return null
      if(current) lines.push(current)
      current = ''
      for(const ch of word){
        if(ctx.measureText(current+ch).width > width){ lines.push(current); current = '' }
        current += ch
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

export function scene(deck:Deck,s:Slide,index:number,sections:Section[]):Scene {
  const [background,ink,tint,soft,face] = themes[s.design?.theme ?? deck.theme]
  const accent = (s.design?.accent ?? deck.accent) || tint, font = (s.design?.font ?? deck.font) || face
  const items:Item[] = []
  const rect=(x:number,y:number,w:number,h:number,color:string,kind:Shape['kind']='rect')=>items.push({kind,x,y,w,h,color})
  function label(value:string,x:number,y:number,w:number,h:number,max:number,field?:Field,color=ink,
      family='Arial',bold=false,url?:string) {
    value=plain(value).replace(/\b([A-Z]{3} )([1-9]\d{4,})\b/g,(_,code,amount)=>code+readable(amount))
    if(!value.trim()) return
    let size=max
    let lines:string[]=[]
    do {
      const wrapped=wrap(value,(bold?'bold ':'')+size+'px '+family,w*.96,size>14)
      if(wrapped){
        lines=wrapped
        if(lines.length*size*1.19<=h) break
      }
      size--
    } while(size>4)
    items.push({kind:'label',x,y,w,h,lines,font:family,size,color,bold,field,url})
  }
  function photo(x:number,y:number,w:number,h:number){
    if(s.image)items.push({kind:'photo',x,y,w,h,data:s.image.data,alt:s.image.alt})
  }
  const isGuide=deck.output==='guide'
  const height=isGuide?1600:720
  if(s.video&&!validVideo(s.video.url))s={...s,video:null}
  if(s.figure&&!brokenFigure(s.figure)&&s.figure.layout===s.layout&&!s.image){
    return renderLesson({s,deck,index,items,label,rect,height,figure:s.figure})
  }
  const foot=height-88
  const cover=s.layout==='Opening'
  const source=citations(s,sections)
  const folio=String(index+1).padStart(2,'0')
  const count=s.parts.length
  const secondary=background==='#112842'||background==='#221F26'?'#B7CDEC':'#347970'
  const rule=(x:number,y:number,w:number,c=soft)=>rect(x,y,w,2,c)
  const dot=(x:number,y:number,r:number,c:string)=>rect(x-r,y-r,r*2,r*2,c,'ellipse')
  const part=(i:number,x:number,y:number,w:number,h:number,max=34,c=ink)=>label(s.parts[i]||'',x,y,w,h,max,`part${i}`,c,font,font==='Arial')
  const detail=(i:number,x:number,y:number,w:number,h:number,max=26,c=ink)=>label(s.details[i]||'',x,y,w,h,max,`detail${i}`,c)
  const title=(x:number,y:number,w:number,h:number,max=64,c=ink)=>label(s.heading,x,y,w,h,max,'heading',c,font,font==='Arial')
  const body=(x:number,y:number,w:number,h:number,max=30,c=ink)=>label(s.layout==='Chart'?readable(s.explanation):s.explanation,x,y,w,h,max,'explanation',c)
  const small=(v:string,x:number,y:number,w:number,c=accent)=>label(v,x,y,w,27,18,undefined,c,'Arial',true)
  const ordinal=(i:number)=>String(i+1).padStart(2,'0')
  function branch(x:number,y:number,w:number,n:number){
    const mid=x+w/2
    rect(mid-1.5,y,3,28,accent)
    rule(x+w/(2*n),y+28,w-w/n,accent)
    for(let i=0;i<n;i++){
      const at=x+w*(i+.5)/n
      rect(at-1.5,y+28,3,30,accent)
      dot(at,y+59,7,accent)
    }
  }
  function columns(y:number,h:number,n=count){
    const width=1156/n
    for(let i=0;i<n;i++){
      const x=64+i*width
      if(i)rect(x-18,y,2,h,soft)
      part(i,x,y,width-28,Math.min(82,h*.36),35,accent)
      detail(i,x,y+Math.min(87,h*.39),width-30,h-Math.min(87,h*.39),27)
    }
  }
  // Schematic, with no numerical axis. The geometry illustrates separation or clustering.
  function scatter(x:number,y:number,w:number,h:number,cluster:boolean){
    const gutter=25
    for(let i=0;i<6;i++)rule(x,y+i*(h-46)/5,w,soft)
    for(let i=0;i<=7;i++)rect(x+i*w/7,y,1,h-46,soft)
    const points=[[.12,.28],[.19,.41],[.28,.35],[.31,.13],[.17,.17],[.34,.31],[.1,.48],[.37,.21],[.25,.51],[.46,.11],[.13,.68],[.22,.62]]
    const px=(f:number)=>x+gutter+f*(w-2*gutter),py=(f:number)=>y+f*(h-47)
    for(const [u,v] of points){
      dot(px(u),py(v),10,accent)
      rect(px(1-u)-9,py(1-v)-9,18,18,secondary)
    }
    if(!cluster){
      for(let i=0;i<=34;i++)dot(px(.25+.5*i/34),py(.97-.94*i/34),2.7,ink)
    }
    small(cluster?'Similar observations form groups':'A boundary separates two classes',x,y+h-30,w,ink)
  }
  function flow(y:number){
    const width=1154/count
    const timeline=s.layout==='Timeline'
    if(timeline)rule(78,y+31,width*(count-1),accent)
    for(let i=0;i<count;i++){
      const x=64+width*i
      if(timeline)dot(x+16,y+31,13,accent)
      else{
        label(ordinal(i),x,y,width-40,63,46,undefined,accent,font)
        if(i<count-1){
          rule(x+75,y+28,width-105,accent)
          label('›',x+width-40,y-9,35,69,52,undefined,accent)
        }
      }
      part(i,x,y+76,width-25,85,35)
      detail(i,x,y+175,width-27,139,25)
    }
  }
  function table(y:number,h:number){
    const step=h/count
    for(let i=0;i<count;i++){
      const top=y+i*step
      rule(64,top,1150,i===0?accent:soft)
      part(i,64,top+10,355,step-20,32,accent)
      detail(i,450,top+10,757,step-20,27)
    }
  }
  function readable(value:string){
    return value.replace(/\b(\d{5,})(?=\b)/g,number=>number.replace(/\B(?=(\d{3})+(?!\d))/g,','))
  }
  function chart(y:number){
    const max=Math.max(...s.rows.map(r=>Number(r[1])))||1
    const showBars=s.layout==='Chart'&&validSeries(s.rows)
    const gap=Math.min(95,346/s.rows.length)
    s.rows.forEach(([name,n,unit],i)=>{
      const top=y+gap*i
      rule(480,top,730)
      label(name,480,top+11,195,gap-16,25)
      if(showBars){
        rect(690,top+14,335,23,soft)
        if(Number(n)>0)rect(690,top+14,335*Number(n)/max,23,Number(n)===max?accent:secondary)
      }
      label(readable(n)+unit,1046,top+9,168,gap-16,26,undefined,accent,'Arial',true)
    })
  }
  const keywords=s.heading+' '+s.explanation
  const grouping=/cluster|unsupervised|grouping/i.test(keywords)
  const classification=/\b(classif\w*|supervised learning|machine learning)\b/i.test(keywords)
  const plot=(grouping||classification)&&(cover||s.layout==='Split'||s.layout==='Concept')
  const image=!!s.image && (cover||['Feature','Split'].includes(s.layout))
  const identity=[s.edited?'Edited':s.provenance==='Source excerpt'?'Source excerpt':s.provenance==='Source summary'?'Source summary':'AI explanation',source].filter(Boolean).join('   /   ')
  const top=deck.synthetic?'Synthetic example':isGuide?'Chapter '+folio+'     /     '+identity:identity
  const band=cover&&!image
  if(band)rect(0,0,1280,610,ink)
  // Strong headers and numbers should survive substitution in PowerPoint.
  const fore=band?background:ink
  small(top,64,28,978,band?background:accent)
  small(folio+'   /   '+ordinal(deck.slides.length-1),1112,28,124,fore)
  if(cover){
    if(plot||image){
      title(64,115,591,240,84,fore)
      body(66,384,567,178,31,fore)
      if(image)photo(677,94,538,466)
      else{
        rect(685,86,530,471,background)
        scatter(729,132,440,390,grouping)
      }
    }else if(!deck.synthetic&&deck.slides.length>=3&&deck.slides.length<=6&&!isGuide){
      const agenda=deck.slides.slice(1)
      const gap=404/agenda.length
      const light=ink==='#F0F7FF'||ink==='#FFFAF2'
      const tint=light?'#D2E1EE':soft
      rect(824,74,456,536,tint)
      rect(824,74,6,536,accent)
      // A real deck index alongside the opening statement, not stock artwork.
      title(61,113,708,246,88,fore)
      body(65,393,682,176,31,fore)
      const railInk=light?background:ink
      small('IN THIS DECK',870,100,338,railInk)
      agenda.forEach((slide,j)=>{
        const y=152+j*gap
        rule(869,y,346,railInk)
        label(ordinal(j+1),870,y+18,44,34,22,undefined,railInk,'Arial',true)
        label(slide.heading,925,y+13,289,gap-23,31,undefined,railInk,font)
      })
    }else{
      title(62,105,1154,215,90,fore)
      body(67,344,1060,132,34,fore)
      rule(68,506,1130,fore)
      for(let i=0;i<count;i++)part(i,68+i*(1140/count),528,1110/count-16,62,25,fore)
    }
  }else if(image&&s.layout==='Feature'){
    photo(65,76,1150,319)
    title(64,420,490,174,50)
    body(596,420,611,175,29)
  }else if(image||plot){
    title(64,83,540,165,60)
    body(66,267,535,160,32)
    if(count){rule(65,449,520,accent);part(0,65,465,520,45,29,accent);detail(0,66,516,526,89,23)}
    if(image)photo(655,86,560,500)
    else scatter(668,110,528,442,grouping)
  }else if(s.layout==='Chart'||(s.layout==='Table'&&s.rows.length)){
    title(64,84,1150,136)
    body(65,250,374,302,32)
    chart(247)
  }else if(s.layout==='Equation'&&s.equation){
    title(64,85,1145,121)
    label(s.equation,64,228,1140,143,76,'equation',accent,'Georgia')
    body(65,413,1116,156,32)
  }else if(s.layout==='Worked example'&&count){
    rect(0,68,458,529,ink)
    title(49,101,362,187,53,background)
    body(51,315,352,248,28,background)
    const gap=506/count
    s.parts.forEach((_,i)=>{
      const y=97+i*gap
      label(ordinal(i),497,y,60,57,35,undefined,accent,font)
      part(i,577,y,630,44,32)
      detail(i,577,y+45,630,gap-58,26)
      if(i<count-1)rule(497,y+gap-9,706)
    })
  }else if(!isGuide&&s.layout==='Mind map'&&count>=2){
    title(64,76,1148,114,57)
    rect(64,235,440,297,ink)
    body(93,262,385,240,29,background)
    const gap=387/count
    rect(540,205+gap/2,3,387-gap,accent)
    rule(504,385,38,accent)
    for(let i=0;i<count;i++){
      const y=205+i*gap
      rule(541,y+gap/2,39,accent)
      dot(580,y+gap/2,6,accent)
      part(i,606,y,594,39,29,accent)
      detail(i,606,y+40,600,gap-46,23)
    }
  }else if(!isGuide&&s.layout==='Summary'&&count){
    rect(0,70,507,524,ink)
    title(53,110,405,172,63,background)
    body(54,309,397,240,31,background)
    const gap=502/count
    for(let i=0;i<count;i++){
      const y=92+gap*i
      rule(550,y-4,658,i===0?accent:soft)
      part(i,550,y+10,660,48,34,accent)
      detail(i,550,y+61,657,gap-68,25)
    }
  }else if(s.layout==='Resources'&&s.video){
    title(64,78,1150,155)
    body(64,260,1102,141,33)
    label(s.video.title,66,436,1120,132,38,undefined,accent,font,false,s.video.url)
  }else if(isGuide&&count&&s.layout!=='Process'&&s.layout!=='Timeline'){
    title(62,82,1150,105,64)
    body(65,198,1124,96,31)
    if(count===1){
      rect(64,328,1150,252,soft)
      part(0,96,370,336,151,41,accent)
      detail(0,481,370,686,155,31)
    }else table(326,274)
  }else if(count){
    title(64,78,1150,103,59)
    body(65,191,1128,98,31)
    if(s.layout==='Hierarchy'&&count>1){
      branch(54,303,1150,count)
      columns(390,216)
    }else if(['Process','Timeline'].includes(s.layout)&&count>1)flow(302)
    else if(s.layout==='Table'||s.layout==='Case study')table(313,290)
    else if(s.layout==='Comparison'){
      rule(65,316,1148,accent)
      columns(351,236)
    }else{
      const gap=302/count
      for(let i=0;i<count;i++){
        const y=308+i*gap
        rule(65,y,1145)
        part(i,66,y+9,330,gap-17,30,accent)
        detail(i,438,y+9,761,gap-17,26)
      }
    }
  }else{
    title(64,88,1140,150,66)
    body(64,263,1138,198,38)
    const evidence=s.evidence.find(e=>e.quote!==s.explanation)
    if(evidence){rule(65,482,1142,accent);label(evidence.quote,66,503,1120,95,25)}
  }
  if(isGuide){
    rule(64,631,1150,accent)
    const visualOnly=cover||plot||image||['Chart','Equation','Resources'].includes(s.layout)
    const evidence=s.evidence.filter(e=>e.quote!==s.heading&&e.quote!==s.explanation&&!s.details.includes(e.quote))
    if(visualOnly&&count){
      small('Study notes',64,661,640)
      table(716,380)
    }else{
      small('Study notes',65,674,565)
      const text=s.notes||evidence[0]?.quote||s.objective||s.explanation
      label(text,66,732,1115,244,36,'notes',ink,font)
      const quote=evidence.find(e=>/[.!?。！？]$/.test(e.quote)&&!/^\p{Ll}/u.test(e.quote)
        && ![s.explanation,text,...s.details].some(t=>t.includes(e.quote)))
      if(quote){
        label('Source   /   '+quote.quote,66,1012,1110,94,24)
      }else if(s.objective&&s.objective!==text&&!s.objective.endsWith('using this section only.')){
        label('Learning goal   /   '+s.objective,66,1012,1110,94,24)
      }
    }
    rect(64,1144,1152,315,ink)
    small('Recall',94,1174,385,background)
    label(s.question||s.objective||'Explain this topic in your own words.',94,1218,1070,95,34,'question',background,font)
    label(s.answer||s.notes||s.explanation,94,1331,1073,106,26,'answer',background)
  }
  rule(64,foot,1150,accent)
  const credit=image?s.image?.credit:''
  if(s.video){
    small('Watch on YouTube',65,foot+23,183)
    label(movieText(s.video),256,foot+15,credit?651:943,60,19,undefined,ink,'Arial',true,s.video.url)
    // Visible underline also indicates the link when printed in monochrome.
    rule(65,foot+54,158,accent)
    const watch=items.find(item=>item.kind==='label'&&item.lines[0]==='Watch on YouTube')
    if(watch?.kind==='label')watch.url=s.video.url
  }else if(!credit){
    const context=deck.slides[0].heading
    const next=deck.slides[index+1]
    if(!deck.synthetic){
      if(index>0)label(context,65,foot+19,527,53,19,undefined,ink)
      if(next) label('Next    /    '+next.heading,630,foot+19,580,53,19,undefined,accent)
      else small('END    /    '+folio,1062,foot+17,153)
    }
  }
  if(credit)label(credit,s.video?930:65,foot+12,s.video?285:1120,63,17,undefined,accent,'Arial',false,s.image?.url)
  return {items,background,height}
}

export function checkScene(art:Scene){
  const labels=art.items.filter((i):i is Label=>i.kind==='label')
  for(const item of art.items){
    if(![item.x,item.y,item.w,item.h].every(Number.isFinite)||item.w<=0||item.h<=0)return 'Invalid drawing dimensions.'
    if(item.kind==='stroke'&&(item.points.length<2||!item.points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y))))return 'A diagram connector is incomplete.'
    if(item.kind==='photo'&&!/^data:image\/jpeg;base64,\S+$/i.test(item.data))return 'Missing or unsupported image.'
    if(item.kind==='label'&&item.url&&!/^https:\/\/(?:www\.youtube\.com\/watch\?v=[\w-]{11}$|commons\.wikimedia\.org\/wiki\/|arxiv\.org\/abs\/)/.test(item.url))return 'Check the resource link.'
    if(item.x<0||item.y<0||item.x+item.w>1281||item.y+item.h>art.height+1)return 'An element crosses the page edge.'
  }
  for(const [i,a] of labels.entries()){
    if(a.size<14 || a.lines.length*a.size*1.19>a.h+1)return 'Shorten the text in '+(a.field||'the caption')+'.'
    if(labels.slice(i+1).some(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>2 &&
      Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>2))return 'Two text regions overlap.'
  }
  return ''
}
