import { useId } from 'react'

// The curved R and the five angular letters share a 190-unit cap height.
// Intersect the actual letter contours at each baseline, including the counter.
const letters = [
  [0,0, 33,0, 92,157, 150,0, 182,0, 109,190, 74,190],
  [196,0, 333,0, 333,27, 226,27, 226,79, 320,79, 320,106, 226,106, 226,163, 336,163, 336,190, 196,190],
  [361,0, 444,0, 464,2, 480,7, 494,16, 504,29, 510,44, 512,59, 510,75, 505,89, 496,100, 485,109, 471,115, 518,190, 482,190, 439,120, 391,120, 391,190, 361,190],
  [391,27, 391,93, 444,93, 457,92, 469,87, 477,79, 481,69, 482,59, 480,47, 474,37, 466,31, 455,28, 444,27],
  [524,0, 682,0, 682,28, 618,28, 618,190, 588,190, 588,28, 524,28],
  [702,0, 732,0, 732,190, 702,190],
  [754,0, 791,0, 841,71, 892,0, 928,0, 860,93, 931,190, 893,190, 840,115, 787,190, 751,190, 821,94],
]
const solid = letters.map(points => 'M' + points.join(' ') + 'Z').join('')
const lines = Array.from({length:19}, (_,i) => {
  const y = 10*i + 5
  const hits:number[] = []
  for (const points of letters) {
    for (let a=0,b=points.length-2; a<points.length; b=a,a+=2) {
      const low = points[a+1], high = points[b+1]
      if ((low > y) !== (high > y)) hits.push(points[a] + (y-low) * (points[b]-points[a]) / (high-low))
    }
  }
  hits.sort((x,y) => x-y)
  return hits.map((x,j) => j%2 ? '' : 'M'+x+' '+(y-3.2)+'H'+hits[j+1]+'v6.4H'+x+'Z').join('')
})

export function Wordmark() {
  const clip = useId()
  return <svg className="vx-mark" viewBox="0 0 931 190" aria-hidden="true" fill="currentColor">
    <clipPath id={clip}><rect width="931" height="190" className="vx-cut"/></clipPath>
    <path fillRule="evenodd" d={solid} clipPath={'url(#'+clip+')'}/>
    <g stroke="currentColor" strokeWidth="1.35" className="vx-lines">
      {lines.map((d,i) => <path key={i} d={d} visibility="hidden"/>)}
    </g>
  </svg>
}
