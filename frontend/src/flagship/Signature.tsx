import { useLayoutEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowDown, RotateCcw, SkipForward } from 'lucide-react'
import type { FilmState } from './motion'
import './signature.css'
import './scroll.css'
import './materials.css'

export function Playback({ state, name }: { state: FilmState; name: string }) {
  if (state.reduced) return null
  return (
    <>
      <button
        type="button"
        className={state.playing ? 'film-skip' : 'film-replay'}
        aria-label={(state.playing ? 'Skip ' : 'Replay ') + name}
        onClick={state.playing ? state.finish : state.replay}
      >
        {state.playing ? (
          <>
            Skip <SkipForward size={14} />
          </>
        ) : (
          <>
            <RotateCcw size={15} />
            Replay
          </>
        )}
      </button>
      {state.playing && state.painted && (
        <div className="scroll-instruction" aria-hidden="true">
          <ArrowDown size={16} strokeWidth={1.6} />
          Scroll to {state.film === 'focus' ? 'unfold' : state.film === 'breakaway' ? 'ride' : 'ascend'}
          <span>
            <i />
          </span>
        </div>
      )}
    </>
  )
}

// One fixed-size piece of type survives route and suspense changes.
// Only its container travels. Its light never uses the film clock.
export function Signature() {
  const { pathname, hash } = useLocation()
  const node = useRef<HTMLAnchorElement>(null)
  const home = pathname === '/' && !['#example', '#main'].includes(hash)
  const product = ['/workspace/new', '/workspace/transform', '/presentations'].includes(pathname.replace(/\/$/, ''))
  useLayoutEffect(() => {
    const mark = node.current!
    const pause = () => mark.style.setProperty('--running', document.hidden ? 'paused' : 'running')
    pause()
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])
  return (
    <Link
      id="signature"
      to="/"
      state={{gateway:true}}
      ref={node}
      aria-label="Vertix home"
      hidden={!home && !product}
      className={home ? 'signature-gate' : 'signature-product'}
    >
      <span>VERTIX</span>
    </Link>
  )
}
