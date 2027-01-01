export const layouts = ['Opening','Feature','Split','Comparison','Process','Timeline','Concept','Equation','Chart','Table','Summary','Hierarchy','Mind map','Worked example','Case study','Resources'] as const
export type Layout = typeof layouts[number]
export const themes = {
  'Academic Editorial': ['#F6F2E9','#182B3A','#A03629','#DFDCCE','Georgia'],
  'Botanical': ['#EAF0E3','#123D32','#35644D','#CBDCC4','Georgia'],
  'Modern Minimal': ['#FFFFFF','#141623','#214BC1','#DFE8FF','Arial'],
  'Technical Blueprint': ['#112842','#F0F7FF','#6BD9EE','#254565','Consolas'],
  'Cinematic Narrative': ['#221F26','#FFFAF2','#F1B79E','#493943','Georgia'],
}
export type Theme = keyof typeof themes
export const styles: Record<string, Theme> = {Editorial:'Academic Editorial', Academic:'Technical Blueprint', Minimalist:'Modern Minimal', Cinematic:'Cinematic Narrative', Professional:'Botanical'}
export const languages: Record<string,string> = {English:'en',Hindi:'hi',Tamil:'ta',Spanish:'es',French:'fr',German:'de',Japanese:'ja',Portuguese:'pt',Chinese:'zh',Korean:'ko',Italian:'it',Arabic:'ar',Telugu:'te',Kannada:'kn'}
export type Output = 'presentation'|'guide'
export const defaults = {output:'presentation' as Output,purpose:'General', detail:'Balanced', style:'Editorial', audience:'', language:'English', count:0, images:true, graphics:true, prompt:''}
export type Brief = typeof defaults
export type Passage = {page:number; text:string; ocr:boolean}
export type Section = Passage & {concept:string; summary:string; heading:string; subheadings?:string[];highlights?:string[]}
export type Step = {figure?:import('./lesson').Figure; heading:string; objective?:string; guidance?:string; subject?:string; layout:Layout; refs:number[]; topic:string}
export type Plan = {brief:Brief; sections:Section[]}
export type Picture = {data:string; alt:string; credit:string; url?:string}
export type Movie = {title:string; channel:string; duration:string; url:string; thumbnail?:string}
export type Resources = {video?:Movie|null; image?:Picture|null; status?:string}
export type Block={label:string; detail:string}
export type SlideStyle = {theme:Theme; font:string; accent:string}
export type Slide = Step & Resources & {
  design?:Partial<SlideStyle>
  question?:string; answer?:string; provenance?:string; warning?:string; details:string[]
  explanation:string; parts:string[]; notes:string; equation:string; rows:[string,string,string][]
  evidence:{page:number; quote:string; ocr:boolean}[]; edited?:boolean
}
export type Deck = {output?:Output;slides:Slide[]; theme:Theme; font:string; accent:string; synthetic?:boolean}
export const blank = (): Slide => ({heading:'New slide',layout:'Concept',topic:'',refs:[],explanation:'Write your explanation here.',parts:[],details:[],notes:'',equation:'',rows:[],evidence:[],edited:true})
export function citations(slide:Pick<Step,'refs'>, sections:Section[]){
  const pages = [...new Set(slide.refs.map(i=>sections[i]?.page).filter(Boolean))].sort((a,b)=>a-b)
  return pages.length ? 'PDF p. ' + pages.reduce<string[]>((out,p,i)=>{if(i&&p===pages[i-1]+1)out[out.length-1]=out[out.length-1].split('–')[0]+'–'+p;else out.push(String(p));return out},[]).join(', ') : slide.refs.length ? 'Pasted notes' : ''
}
export const stepOf = ({heading,subject,objective,guidance,layout,refs,topic}:Step):Step => ({heading,subject,objective,guidance,layout,refs,topic})
export const movieText = (m:Movie) => [m.title,m.channel,m.duration].filter(Boolean).join('  ·  ')
export function plain(value:string){
  return value.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/^\s*(?:#{1,6}\s+|[-*•>]\s+)/gm,'')
    .replace(/\*\*|__|~~|\x60/g,'').replace(/(?<!\w)([_*])([^*_\n]+)\1(?!\w)/g,'$2').trim()
}
