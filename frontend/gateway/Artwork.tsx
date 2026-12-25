import { Check, Flower2, ScanLine } from 'lucide-react'
import earth from './earth.jpg'

export function Papers() {
  return <span className="still-life papers" aria-hidden="true">
    <span className="receipt object">
      <Flower2 size="3em" strokeWidth={1.3}/>
      <b>KISSA</b><small>TOKYO · 03.14</small>
      <span>Matcha&emsp; 560<br/>Toast&emsp;&emsp; 420<br/>Coffee&emsp; 480</span>
      <strong>¥1,460</strong><i/>
    </span>
    <span className="bill object">
      <span className="shop"><i/> Aoi Press</span>
      <span className="bill-head">Invoice <small>№ 071</small></span>
      <span className="items"><span>Art prints</span><span>¥12,000</span>
        <span>Bookbinding</span><span>¥6,400</span>
        <b>Total</b><b>¥18,400</b>
      </span>
      <span className="bill-line"/><span className="stamp">青</span>
    </span>
    <span className="fields object">
      <span><ScanLine size="1.15em"/> Extracted fields</span>
      <span>Vendor <b>Aoi Press</b><Check size="1em"/></span>
      <span>Invoice <b>071</b><Check size="1em"/></span>
      <span>Total <b>¥18,400</b><Check size="1em"/></span>
    </span>
  </span>
}

export function Planet() {
  return <svg viewBox="0 0 360 300" className="saturn" aria-hidden="true">
    <g transform="rotate(-24 180 150)">
      <circle cx="180" cy="150" r="105" fill="#f66c40"/>
      <path d="M81 116Q180 156 279 116 M75 148Q180 183 285 148 M86 196Q180 227 274 196" stroke="#ffe084" strokeWidth="9" fill="none"/>
      <path d="M92 93Q180 134 268 93 M83 110Q180 147 277 110 M77 166Q180 200 283 166" stroke="#942846" strokeWidth="3" fill="none"/>
      <path d="M190 46a105 105 0 0 1-33 207Q310 188 190 46" fill="#621842" opacity=".36"/>
      {[0,1,2,3,4].map(i=><path key={i} d={'M80 118C'+(-i*11)+' 128 '+(-i*14)+' '+(176+i*11)+' 180 '+(176+i*10)+'S'+(360+i*11)+' 129 280 118'}
        fill="none" stroke={i===2?'#ffbc53':'#fff3c4'} strokeWidth={i===1?7:2}/>)}
    </g>
    <circle cx="48" cy="49" r="15" fill="#ffdb7f"/>
    <path fill="#fff4cf" d="M296 36q1 21 19 22-18 2-19 23-2-21-20-23 18-2 20-22M74 232q1 12 12 13-11 1-12 13-2-12-13-13 11-1 13-13"/>
  </svg>
}

export function Slides() {
  return <span className="still-life slides" aria-hidden="true">
    <span className="lecture object">Lecture notes<br/><b>Planetary systems</b><i/><i/><i/><i/></span>
    <span className="orbit-slide object">
      <small>ASTRONOMY&emsp; /&emsp; 01</small><strong>Beyond<br/>Earth</strong>
      <Planet/>
      <span>Our solar system</span>
    </span>
    <span className="earth-slide object">
      <img src={earth} alt="" />
      <b>The blue<br/>planet</b>
      <small>NASA · Apollo 17</small>
    </span>
    <span className="chart-slide object">
      <b>Planet sizes</b>
      <span className="chart-bars">{[38,95,100,53].map((height,i)=>
        <i key={i} style={{height:height+'%'}} />)}</span>
      <small>Mercury&emsp; Venus&emsp; Earth&emsp; Mars</small>
    </span>
  </span>
}

export function Contours() {
  return <svg className="contours" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
    {Array.from({length:25},(_,i)=><path key={i} d={'M-10 '+(490+i*18)+' C290 '+(490+i*24)+' 370 '+(900+i*14)+' 800 '+(445+i*18)+' S1370 '+(120+i*28)+' 1620 '+(190+i*11)} />)}
  </svg>
}
