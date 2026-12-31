import { useRef, useState, type ReactNode } from 'react'
import './readingDesk.css'

export function ReadingDesk({ children, source }: { children: ReactNode; source: ReactNode }) {
  const desk = useRef<HTMLDivElement>(null)
  const [portion, resize] = useState(60)
  const adjust = (p: number) => resize(Math.round(Math.max(38, Math.min(62, p))))
  return (
    <div
      ref={desk}
      className="workspace-columns reading-desk"
      style={{ '--portion': portion + 'fr', '--rest': 100 - portion + 'fr' } as React.CSSProperties}
    >
      {source}
      <div
        className="desk-divider"
        tabIndex={0}
        role="separator"
        aria-label="Resize source preview"
        aria-valuemin={38}
        aria-valuemax={62}
        aria-valuenow={portion}
        aria-orientation="vertical"
        onKeyDown={(e) => {
          const step = { ArrowLeft: portion - 2, ArrowRight: portion + 2, Home: 38, End: 62, Enter: 60 }
          if (Object.hasOwn(step, e.key)) {
            e.preventDefault()
            adjust(step[e.key as keyof typeof step])
          }
        }}
        onPointerDown={(e) => {
          if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const { x, width } = desk.current!.getBoundingClientRect()
          adjust(((e.clientX - x) / width) * 100)
        }}
        onDoubleClick={() => resize(60)}
      />
      {children}
    </div>
  )
}
