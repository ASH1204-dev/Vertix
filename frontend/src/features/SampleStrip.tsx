import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'

export const sampleTypes = [
  { name:'Report', owner:'Folio Goods', color:'#347d70', art:'M8 32V21h5v11zm8 0V16h5v16zm8 0V20h5v12zm8 0V10h5v22z' },
  { name:'Contract', owner:'Rowan Press', color:'#875339', art:'M6 15h31v2H6zm0 6h24v2H6zm0 6h29v2H6zm0 6h16v2H6z' },
  { name:'Receipt', owner:'Cedar & Rye', color:'#996829', art:'M12 13h20v8q0 10-10 10T12 21zm20 2q16 5-1 11v-3q8-4 1-5zM9 33h27v2H9z' },
  { name:'Statement', owner:'Harbor Bank', color:'#46638b', art:'M21 8a13 13 0 1 0 13 15H21zm3 0v12h12A13 13 0 0 0 24 8' },
  { name:'Invoice', owner:'Northline Materials', color:'#974633', art:'M6 10h32v5H6zm0 8h12v3H6zm21 0h11v3H27zM6 24h12v3H6zm21 0h11v3H27zM6 30h32v2H6z' },
]
export function PaperIcon({index}:{index:number}) {
  const {color,art}=sampleTypes[index]
  return <svg aria-hidden="true" className="paper-icon" viewBox="0 0 56 66" fill={color}>
    <rect width="44" height="55" x="7" y="6" rx="3" transform="rotate(9 28 33)"/>
    <g transform="rotate(-6 28 33) translate(4 5)">
      <path d="M1 0H33L44 11V55H1Z" fill="#fcfaf2" stroke="#293d362f"/>
      <path d="M33 0 44 11H33" opacity=".4"/>
      <path d={art}/>
      <path d="M7 40H37M7 45H27" stroke={color} opacity=".54" strokeWidth="1.7"/>
    </g>
  </svg>
}
export function SampleStrip({choose,disabled}:{choose?:(i:number)=>void;disabled?:boolean}) {
  return <section className="sample-strip" aria-label="Synthetic samples">
    <div className="sample-title"><h2>Try a sample</h2><span>Synthetic documents</span></div>
    <div className="sample-items">
      {sampleTypes.map(({name,owner},i)=>{
        const content=<><PaperIcon index={i}/><span><b>{name}</b><small>{owner}</small></span><ArrowUpRight size={15}/></>
        return choose ? <button type="button" key={name} aria-label={name} onClick={()=>choose(i)} disabled={disabled}>{content}</button> :
          <Link key={name} to={'/workspace/new?sample='+name.toLowerCase()}>{content}</Link>
      })}
    </div>
  </section>
}
