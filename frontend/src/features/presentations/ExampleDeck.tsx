import { useEffect, useState } from 'react'
import { lakes, report } from '../../fixtures/atlas'
import { Editor } from './Editor'
import { blank, defaults } from './model'
import type { Deck } from './model'

function sampleDeck(artwork:string): Deck {
  return {
  theme:'Botanical', font:'', accent:'', output:'presentation', synthetic:true,
  slides:[
    {...blank(), layout:'Opening', heading:report.title, explanation:'North Basin · Summer depth survey',
      image:{data:artwork,alt:'A lake winding between mountain ridges',credit:'Vertix   /   Synthetic field report'},
      notes:'Introduce the three lakes in this synthetic survey.'},
    {...blank(), layout:'Chart', heading:'Depth by lake', explanation:'Mirror Lake is the deepest at 32 metres.',
      rows:lakes.map(({name,depth})=>[name,String(depth),'m']),notes:'Read the depths in metres. Compare the two ends of the range.'},
    {...blank(), layout:'Comparison', heading:'A difference of 14 metres', explanation:'Compare the two ends of the depth range.',
      parts:['Pine Lake','Mirror Lake'],details:['18 metres deep','32 metres deep'],notes:'Cedar Lake falls between the two at 24 metres.'},
    {...blank(),layout:'Summary', heading:'Three lakes, one basin',explanation:'Depth varies across the basin.',
      parts:lakes.map(lake=>lake.name),details:lakes.map(lake=>lake.depth+' metres'),notes:'These numbers are synthetic examples.'},
  ],
  }
}
export default function ExampleDeck({reset}:{reset:()=>void}) {
  const [deck,setDeck] = useState<Deck>()
  const [failed,setFailed] = useState(false)
  useEffect(()=>{
    // Both exporters require JPEG bytes in a data URL, not a public asset path.
    const controller = new AbortController()
    const reader = new FileReader()
    reader.onload = ()=>setDeck(sampleDeck(String(reader.result)))
    reader.onerror = ()=>setFailed(true)
    void fetch('/alpine.jpg', {signal:controller.signal}).then(async response=>{
      if (!response.ok) throw new Error('Missing sample artwork')
      const file = await response.blob()
      controller.signal.throwIfAborted()
      reader.readAsDataURL(file)
    }).catch(()=>{if (!controller.signal.aborted) setFailed(true)})
    return ()=>{controller.abort();reader.abort()}
  },[])
  if (failed) return <main className="route-loading"><p role="alert">The sample deck could not load.</p>
    <button type="button" className="button" onClick={reset}>Back to Studio</button></main>
  if (!deck) return <p className="route-loading" role="status">Opening sample deck…</p>
  return <Editor initial={deck} plan={{sections:[],brief:defaults}} consent={false} reset={reset}/>
}
