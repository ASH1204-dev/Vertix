import type {Deck,Section,Slide} from './model'
import type {Figure} from './lesson'

const dimensions:Partial<Record<Figure['kind'],[number,number]>>={
  score:[7,2], mix:[7,2], matrix:[7,2], sizes:[6,2], growth:[4,1],
}

export function brokenFigure(f?:Figure){
  const expected=f&&dimensions[f.kind]
  if(!expected||!f)return false
  return !f.data || f.data.length!==expected[0] || f.data.some(row=>
    row.length!==expected[1]||row.some(n=>!Number.isFinite(n)||
      (f.kind==='growth'||f.kind==='sizes'?n<=0||n>100000:Math.abs(n)>99)))
}

export function validVideo(url:string){
  return /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(url)
}

export function blockingIssue(s:Slide){
  if(brokenFigure(s.figure))return 'The diagram is missing valid source data.'
  if(s.video&&(!validVideo(s.video.url)||!s.video.channel.trim()||!s.video.title.trim()))return 'Check the video link and its channel.'
  if(s.image&&!/^data:image\/jpeg;base64,\S+$/i.test(s.image.data))return 'Replace the missing image.'
  if(s.layout==='Feature'&&!s.image&&!s.figure)return 'Select a feature image or another layout.'
  if(s.layout==='Chart'&&!s.figure&&(!s.rows.length||s.rows.some(([label,value])=>!label||!value.trim()||!Number.isFinite(Number(value.replaceAll(',',''))))))return 'Check the data points in this chart.'
  return ''
}

function numbers(text:string){
  return (text.replace(/(\d),(?=\d{3}\b)/g,'$1').match(/(?<![\w.])[+-]?\d+(?:\.\d+)?%?/g)??[])
}

// Review signals, not a claim of semantic fact checking. Don't block an
// instructor's own corrections or derivations simply because they are new.
export function reviewPage(deck:Deck,index:number,sections:Section[]){
  const s=deck.slides[index],messages:string[]=[]
  const before=deck.slides.slice(0,index)
  const type=(p:Slide)=>p.figure?.kind||p.layout
  if(index>=3&&before.slice(-3).every(p=>type(s)===type(p)))messages.push('Four consecutive pages use this layout.')
  if(s.explanation&&before.some(p=>p.explanation.trim()===s.explanation.trim()))messages.push('Repeated explanation.')
  if(s.video&&before.some(p=>p.video?.url===s.video?.url))messages.push('Repeated video.')
  if(s.refs.length&&!s.edited){
    const source=s.refs.map(i=>sections[i]?.text||'').join(' ')
    const supported=new Set(numbers(source))
    const claims=numbers([s.explanation,s.notes,s.answer,s.question,...s.parts,...s.details,...s.rows.flat()].join(' '))
    const missing=[...new Set(claims.filter(v=>!supported.has(v)))]
    if(missing.length)messages.push('Check values absent from the source section: '+missing.slice(0,4).join(', ')+'.')
  }
  return messages.join(' ')
}
