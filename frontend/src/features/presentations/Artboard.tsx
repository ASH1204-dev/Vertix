import type { Field, Scene } from './scene'

export function Artboard({art, edit, miniature=false}:{art:Scene;edit?:(field:Field)=>void;miniature?:boolean}){
  return <svg className="ps-art" viewBox={`0 0 1280 ${art.height}`} xmlns="http://www.w3.org/2000/svg" role={miniature?'img':undefined}>
    <rect width="1280" height={art.height} fill={art.background}/>
    {art.items.map((item,i)=>{
      const {x,y,w,h}=item
      if(item.kind==='stroke')return <polyline key={i} points={item.points.map(p=>p.join(',')).join(' ')} stroke={item.color} strokeWidth={item.weight} fill="none" strokeLinejoin="round"/>
      if(item.kind==='photo')return <image key={i} href={item.data} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid meet"><title>{item.alt}</title></image>
      if(item.kind==='ellipse')return <ellipse key={i} cx={x+w/2} cy={y+h/2} rx={w/2} ry={h/2} fill={item.color}/>
      if(item.kind==='label'){
        const field=item.field
        const content=<text x={x} y={y+item.size*.93} fill={item.color} fontFamily={item.font} fontSize={item.size} fontWeight={item.bold?700:400}>
          {item.lines.map((line,j)=><tspan x={x} dy={j?item.size*1.19:0} key={j}>{line}</tspan>)}
        </text>
        if(edit && field)return <g className="ps-editable" role="button" aria-label={'Edit '+field} key={i} tabIndex={0}
          onClick={()=>edit(field)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();edit(field)}}}>
          <rect x={x-5} y={y-4} width={w+9} height={h+8} fill="transparent"/>{content}</g>
        if(item.url&&!miniature)return <a key={i} href={item.url} target="_blank" rel="noreferrer">{content}</a>
        return <g key={i}>{content}</g>
      }
      return <rect key={i} x={x} y={y} width={w} height={h} fill={item.color}/>
    })}
  </svg>
}
