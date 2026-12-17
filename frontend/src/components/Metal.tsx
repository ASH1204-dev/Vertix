import { useId } from 'react'

// The faces share vertices so their edges stay closed as the viewing angle changes.
const rim = [[54, 42], [136, 42], [301, 378], [466, 42], [542, 42], [323, 490], [276, 490]]
const bevel = [[60, 46], [133, 46], [301, 387], [469, 46], [536, 46], [320, 486], [279, 486]]
const metallic = [
  ['#f9f2e6', '#84929d', '#e0e6ea', '#fbefd8', '#fff8e5', '#dbc5a8'],
  ['#847769', '#292e35', '#707778', '#b1a08b', '#fff8e1', '#827564'],
  ['#ecd9c3', '#71808a', '#172332', '#252525', '#efe5d0', '#766351'],
  ['#e3cdb2', '#f9ebdb', '#fffae5', '#bdafa0', '#887969', '#eddbb9'],
  ['#d5d5c8', '#536671', '#212325', '#928375', '#555052', '#20181a'],
  ['#ffeabb', '#a59378', '#e7cfb1', '#ffe9cc', '#f6dfbe', '#997f67'],
  ['#c4d8de', '#485967', '#1f303e', '#7d8d8c', '#efdbbb', '#ffe6c6'],
]
const sides = [0, 1, 3, 4]

// Orthographic projection of the front, back and side planes of a solid extrusion.
// The fixed viewing offset keeps the upper and right faces visible during the tilt.
export function metalProjector(svg: SVGSVGElement) {
  const front = svg.querySelector('[data-front]')
  const back = svg.querySelector('[data-back]')
  const edges = Array.from(svg.querySelectorAll<SVGElement>('[data-edge]'))
  return (pitch: number, yaw: number, roll: number) => {
    const rad = Math.PI / 180
    const x = (-12 + pitch) * rad
    const y = (-20 + yaw) * rad
    const z = roll * rad
    const cosZ = Math.cos(z)
    const sinZ = Math.sin(z)
    const cosY = Math.cos(y)
    const sinY = Math.sin(y)
    const cosX = Math.cos(x)
    const sinX = Math.sin(x)
    const ux = cosY * cosZ
    const uy = cosY * sinZ
    const vx = sinX * sinY * cosZ - cosX * sinZ
    const vy = sinX * sinY * sinZ + cosX * cosZ
    const dx = (cosX * sinY * cosZ + sinX * sinZ) * 54
    const dy = (cosX * sinY * sinZ - sinX * cosZ) * 54
    const tx = 300 - 300 * ux - 260 * vx
    const ty = 260 - 300 * uy - 260 * vy
    const matrix = (depth: number) => 'matrix(' + [ux, uy, vx, vy, tx + dx * depth, ty + dy * depth].join(' ') + ')'
    back?.setAttribute('transform', matrix(-.5))
    front?.setAttribute('transform', matrix(.5))
    for (const face of edges) {
      const i = Number(face.dataset.edge)
      const [ax, ay] = rim[i]
      const [bx, by] = rim[i + 1]
      const px = ux * (bx - ax) + vx * (by - ay)
      const py = uy * (bx - ax) + vy * (by - ay)
      face.setAttribute('transform', 'matrix(' + [
        px / 100, py / 100, dx / 100, dy / 100,
        ux * ax + vx * ay + tx - dx / 2,
        uy * ax + vy * ay + ty - dy / 2,
      ].join(' ') + ')')
    }
  }
}

export function Metal() {
  const id = useId()
  const fill = (name: string) => 'url(#' + id + name + ')'
  return <svg viewBox="0 0 600 530" className="titanium-object" aria-hidden="true">
    <defs>
      {metallic.map((colors, i) => <linearGradient key={i} id={id + 'edge' + i} x1="0" y1="0" x2={i === 5 ? '1' : '.24'} y2={i === 5 ? '.2' : '1'}>
        {colors.map((color, j) => <stop key={j} offset={j / (colors.length - 1)} stopColor={color} />)}
      </linearGradient>)}
      <linearGradient id={id + 'silver'} gradientUnits="userSpaceOnUse" x1="88" y1="40" x2="312" y2="491">
        <stop stopColor="#fff6e3" /><stop offset=".085" stopColor="#bccbd0" />
        <stop offset=".22" stopColor="#eef0e9" /><stop offset=".41" stopColor="#83929f" />
        <stop offset=".49" stopColor="#4e6270" /><stop offset=".63" stopColor="#26343e" />
        <stop offset=".77" stopColor="#59656b" /><stop offset=".91" stopColor="#d8caba" /><stop offset="1" stopColor="#fff2db" />
      </linearGradient>
      <linearGradient id={id + 'platinum'} gradientUnits="userSpaceOnUse" x1="485" y1="39" x2="314" y2="483">
        <stop stopColor="#fff1db" /><stop offset=".12" stopColor="#cfc1ae" /><stop offset=".25" stopColor="#798691" />
        <stop offset=".42" stopColor="#33404b" /><stop offset=".50" stopColor="#53606a" />
        <stop offset=".61" stopColor="#aab6bc" /><stop offset=".7" stopColor="#f9f3e8" />
        <stop offset=".81" stopColor="#d7ccbf" /><stop offset=".93" stopColor="#70685e" /><stop offset="1" stopColor="#e6d1b9" />
      </linearGradient>
      <linearGradient id={id + 'glint'} x1="0" y1="0" x2="1" y2=".12">
        <stop stopColor="#fff9e8" stopOpacity="0" /><stop offset=".38" stopColor="#ffe4b3" stopOpacity=".17" />
        <stop offset=".68" stopColor="#ffefd1" stopOpacity=".96" /><stop offset=".74" stopColor="#fff2d0" stopOpacity=".39" />
        <stop offset="1" stopColor="#ffda99" stopOpacity="0" />
      </linearGradient>
      <pattern id={id + 'milling'} width="2.25" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-25)">
        <path d="M.6 0v4" stroke="#24211a" strokeWidth=".5" opacity=".42" />
      </pattern>
      <clipPath id={id + 'face'}><polygon points={bevel.join(' ')} /></clipPath>
    </defs>
    <polygon data-back="" points={rim.join(' ')} fill="#372d27" />
    {sides.map((i) => <g data-edge={i} key={i}>
      <path d="M0 0h100v100H0z" fill={fill('edge' + i)} />
      <path d="M0 0h100M0 96h100" fill="none" stroke="#ffe0a1" strokeWidth="1.35" />
      <path d="M0 14h100M0 84h100" fill="none" stroke="#161b20" strokeOpacity=".55" strokeWidth="3" />
      <path d="M0 18h100M0 87h100" fill="none" stroke="#fff0dc" strokeOpacity=".7" strokeWidth="1.5" />
    </g>)}
    <g data-front="">
      <polygon points={rim.join(' ')} fill="#b4bcc3" stroke="#ffe9c3" strokeWidth="1.1" strokeLinejoin="round" />
      {rim.map((a, i) => {
        const next = (i + 1) % rim.length
        return <polygon key={i} points={[a, rim[next], bevel[next], bevel[i]].join(' ')} fill={fill('edge' + i)} />
      })}
      <g clipPath={fill('face')}>
        <polygon points={bevel.join(' ')} fill={fill('silver')} />
        <path d="M279 486 301 387 469 46H536L320 486Z" fill={fill('platinum')} />
        <path d="M60 46H78L279 486Z" fill="#ecf7ff" opacity=".26" />
        <path d="M536 46H520L320 486Z" fill="#18222a" opacity=".48" />
        <path d="M469 46H477L301 387 279 486Z" fill="#f7e8cd" opacity=".63" />
        <polygon points={bevel.join(' ')} fill={fill('milling')} opacity=".22" />
        <path d="M301 387 279 486M520 46 320 486" stroke="#f5ebd9" strokeWidth=".9" fill="none" />
        <g className="titanium-reflection">
          <path d="M173 535H461L700 0H412Z" fill={fill('glint')} />
          <path d="M62 535h30L328 0h-30Z" fill="#fff0c9" opacity=".39" />
        </g>
        <path className="titanium-sweep" d="M-347 534h174L60 0h-174Z" fill={fill('glint')} opacity=".54" />
      </g>
      <polygon points={bevel.join(' ')} fill="none" stroke="#fff3d7" strokeOpacity=".61" strokeWidth="1.25" />
    </g>
  </svg>
}
