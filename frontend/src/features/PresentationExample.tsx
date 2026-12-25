import {useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowRight} from 'lucide-react'
import './presentation-example.css'

const sample = [
  ['Field notes.pdf','In the water cycle, heat turns water into vapour. Cooling forms clouds. Water returns to Earth as rain.'],
  ['Three stages','Vertix identifies evaporation, condensation and precipitation on page one.'],
  ['The water cycle','Evaporation   →   Condensation   →   Rain'],
]
export function PresentationExample(){
  const [step,setStep]=useState(0)
  return <section className="deck-example" aria-label="Presentation Studio example">
    <div>
      <h2>Presentation Studio</h2>
      <p>Turn a PDF, a topic or your own notes into editable slides.</p>
      <div>{['Source PDF','Understanding','Designed slide'].map((text,i)=>
        <button key={text} aria-pressed={step===i} onClick={()=>setStep(i)}>{text}</button>)}</div>
      <Link className="button button-primary" to="/presentations">Create Presentation <ArrowRight size={16}/></Link>
    </div>
    <div className="desk-example-page" data-designed={step===2} aria-live="polite">
      <small>Sample · Water cycle</small>
      <strong>{sample[step][0]}</strong><p>{sample[step][1]}</p>
    </div>
  </section>
}
