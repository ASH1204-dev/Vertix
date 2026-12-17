import { counterweight } from '../features/geometry'

export function Framework({ compact }: { compact: boolean }) {
  const [x, y] = counterweight(0, compact)
  return <svg className="framework" aria-hidden="true" viewBox={compact ? '0 0 350 100' : '0 0 1280 376'}>
    <defs>
      <pattern id="draft-grid" patternUnits="userSpaceOnUse" width="26" height="26">
        <path d="M26 0H0V26" fill="none" stroke="#625642" strokeOpacity=".25" strokeWidth="1" />
      </pattern>
      <linearGradient id="studio-light" x1="0" x2=".8" y1="0" y2="1">
        <stop stopColor="#fff5da" stopOpacity=".1" />
        <stop offset=".45" stopColor="#fff5da" stopOpacity="0" />
        <stop offset="1" stopColor="#382402" stopOpacity=".09" />
      </linearGradient>
    </defs>
    <rect fill="url(#draft-grid)" x={compact ? 222 : 996} y={compact ? 2 : 25}
      width={compact ? 112 : 276} height={compact ? 85 : 248} />
    <g className="drawing">
      <path className="rail" pathLength="1" d={compact ? 'M24 8 V92' : 'M100 25 V353'} />
      <path className="rail" pathLength="1" d={compact ? 'M314 6 V95' : 'M1196 25 V353'} />
      <path className="arc" pathLength="1" d={compact ? 'M40 88 Q170 -65 310 83' : 'M1 261 A639 254 0 0 1 1279 261'} />
      {!compact && <>
        <path className="datum" pathLength="1" d="M26 342H260" />
        <path className="datum" pathLength="1" d="M1256 342H1020" />
        <path className="register" d="M94 25h12M100 19v12 M1190 25h12M1196 19v12 M94 156h12" />
        <path className="register end-tick" d="M1190 342h12M1196 336v12" />
      </>}
    </g>
    <g className="counterweight" transform={'translate(' + x + ' ' + y + ')'}>
      <circle r={compact ? 29 : 86} fill="var(--cobalt)" />
      <circle r={compact ? 29 : 86} fill="url(#studio-light)" />
    </g>
    <g className="wedge">
      <path fill="var(--ochre)" d={compact ? 'M24 50 V88 H68 Z' : 'M100 163 V342 H287 Z'} />
      <path fill="url(#studio-light)" d={compact ? 'M24 50 V88 H68 Z' : 'M100 163 V342 H287 Z'} />
    </g>
    <g className="pendulum" transform={compact ? 'rotate(-16 86 22)' : 'rotate(-16 174 68)'}>
      <path fill="var(--signal)" d={compact ? 'M63 22 H109 A23 23 0 0 1 63 22Z' : 'M94 68 H254 A80 80 0 0 1 94 68Z'} />
    </g>
    <rect className="registration-block" x={compact ? 307 : 1173} y={compact ? 75 : 251}
      width={compact ? 14 : 46} height={compact ? 14 : 46} fill="var(--ink)" />
  </svg>
}
