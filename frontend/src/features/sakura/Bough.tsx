import type { ReactNode } from 'react'

type Pivot = { x:number; y:number }
type JointType = 'branch' | 'shoot' | 'twig' | 'flower' | 'leaf'
function Joint({ x, y, kind, children }: Pivot & { kind:JointType; children:ReactNode }) {
  return <g data-joint={kind} data-x={x} data-y={y}>{children}</g>
}

// A sprite's petiole, rather than the centre of its bounding box, is the hinge.
function Bloom({ x, y, variant, angle, size }: Pivot & { variant:0|1|2|3; angle:number; size:number }) {
  const left = variant % 2 * 640
  const top = variant < 2 ? 0 : 640
  return <Joint x={x} y={y} kind="flower">
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size / 640})`}>
      <svg x={variant === 3 ? -45 : -70} y={variant < 2 ? -586 : variant === 2 ? -566 : -532}
        width="640" height="640" viewBox={`${left} ${top} 640 640`} overflow="hidden">
        <image href="/art/sakura/flowers.webp" width="1280" height="1280"/>
      </svg>
    </g>
  </Joint>
}

function Leaf({ x, y, angle }: Pivot & { angle:number }) {
  return <Joint x={x} y={y} kind="leaf">
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <path d="M0 0Q5 -8 18 -4Q10 3 0 0" fill="#895258"/>
      <path d="M0 0L16 -4Q7 -6 0 0" fill="#ba8380"/>
    </g>
  </Joint>
}

function Twig({ x, y, d, children }: Pivot & {d:string; children:ReactNode}) {
  return <Joint x={x} y={y} kind="twig">
    <path d={d} fill="none" stroke="#33272b" strokeWidth="1.8" strokeLinecap="round"/>
    <path d={d} fill="none" stroke="#a08475" strokeWidth=".7" transform="translate(0 -.8)"/>
    {children}
  </Joint>
}

export function Bough({ right, sparse }: { right?:boolean; sparse:boolean }) {
  return <svg className={right ? 'bough east' : 'bough west'} viewBox="0 0 386 272" fill="#211e22">
    <Joint x={-8} y={236} kind="branch">
      <path d="M-12 270L-5 192 3 186Q11 166 26 154L37 148 52 124 67 93 78 85 65 107 64 122 55 135 87 133 103 125 117 127 111 138Q88 139 72 146L46 160 32 177 15 198 15 214 5 235 2 252Z"/>
      <path fill="#5e4b47" d="M-6 230L4 193 18 176 9 196 32 168 38 155 57 135 77 135 49 142 96 134 54 148 23 177 7 218 1 230 12 203Z"/>
      <path fill="none" stroke="#958177" strokeWidth="1.4" d="M-2 218L4 195 27 162 43 151 51 143 66 138M75 140L105 130M41 148L63 114M22 185L14 197"/>
      <path fill="none" stroke="#0f1116" strokeWidth="2" d="M1 233L10 194 31 169 35 159M35 168L48 154 87 138"/>
      {!right && !sparse && <Joint x={57} y={124} kind="shoot">
        <path d="M56 126L57 105 48 80 49 70 32 44 4 34 -4 22 34 34 40 30 46 48 63 74 64 89 69 102Z"/>
        <path stroke="#816b5e" strokeWidth="2" fill="none" d="M56 92L51 68 35 39 2 29M39 40L56 65 61 86"/>
        <Twig x={52} y={64} d="M52 64L64 51 84 43 88 35M73 48L99 50">
          <Bloom variant={3} x={75} y={47} size={39} angle={-28}/>
          <Leaf x={68} y={50} angle={-67}/>
        </Twig>
        <Twig x={37} y={39} d="M37 39L46 20 63 5 86 -2M45 21L44 5">
          <Bloom variant={3} x={46} y={21} size={32} angle={-75}/>
          <Leaf x={63} y={6} angle={-8}/>
        </Twig>
        <Bloom variant={3} x={61} y={89} size={34} angle={47}/>
      </Joint>}
      <Joint x={65} y={143} kind="shoot">
        <path d="M65 136L97 128 113 123 129 132 149 148 174 153 183 160 208 162 232 174 252 176 268 171 286 173 308 166 283 177 262 177 249 183 223 178 208 170 185 168 168 159 147 155 109 135 73 145Z"/>
        <path stroke="#826659" strokeWidth="1.9" fill="none" d="M71 137L109 126 147 149 178 157 181 162 207 165 228 175 256 179 274 174 287 174"/>
        <path stroke="#a08877" strokeWidth="1" fill="none" d="M119 131L137 145M163 155L176 156M215 168L240 177M261 176L280 173"/>
        <path fill="#483832" d="M100 131l4-8 5 2 3 7-9 3zM146 148l3-3 3 6-3 4zM202 164l5-5 4 8-6 1zM250 180l-2 6-4-7z"/>
        <path fill="none" stroke="#ab8c76" strokeWidth=".8" d="M104 128l2-3 2 3M206 165l1-4M145 148l4 1"/>
        <Twig x={106} y={131} d="M106 131Q136 113 155 117L181 106 188 97M143 116L151 96">
          <Bloom variant={right ? 2 : 1} x={144} y={116} size={63} angle={8}/>
          <Leaf x={142} y={116} angle={-105}/>
          <Bloom variant={3} x={177} y={108} size={31} angle={24}/>
        </Twig>
        <Twig x={209} y={165} d="M209 165L211 148 222 140M210 164Q230 168 239 154">
          <Bloom variant={2} x={204} y={167} size={49} angle={-25}/>
          <Leaf x={231} y={161} angle={-27}/>
        </Twig>
        <Twig x={244} y={179} d="M244 179L266 194 285 196 303 205 316 204M286 197L306 193">
          <Bloom variant={right ? 1 : 2} x={242} y={178} size={54} angle={106}/>
          <Leaf x={285} y={196} angle={58}/>
          <Bloom variant={3} x={304} y={204} size={28} angle={47}/>
        </Twig>
        <Twig x={279} y={175} d="M279 175L301 169 317 156 348 148 361 138M301 168L297 150M320 157L342 164">
          <Bloom variant={3} x={300} y={168} size={39} angle={-43}/>
          <Leaf x={337} y={151} angle={-46}/>
          <Bloom variant={3} x={340} y={150} size={30} angle={27}/>
          <Leaf x={311} y={161} angle={16}/>
        </Twig>
        {!sparse && <Twig x={173} y={157} d="M173 157L181 177 192 182M182 177L178 189">
          <Leaf x={183} y={178} angle={104}/>
          <Bloom variant={3} x={182} y={176} size={23} angle={94}/>
        </Twig>}
      </Joint>
      {!right && <Twig x={7} y={206} d="M7 206L35 210 66 199 80 206 96 226 108 229M36 210L45 188 57 181M92 221L118 216">
        <Bloom variant={3} x={99} y={225} angle={89} size={35}/>
        <Leaf x={88} y={218} angle={-3}/>
        <Bloom variant={3} x={47} y={187} angle={-8} size={25}/>
        <Leaf x={71} y={202} angle={-58}/>
      </Twig>}
    </Joint>
  </svg>
}
