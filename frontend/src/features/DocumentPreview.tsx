import type { ReactNode } from 'react'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide'
import { StateIcon } from '../components/StateIcon'
import { FileText, ChevronLeft, ChevronRight, Minus, Plus, Scaling, MoveHorizontal } from 'lucide-react'
import { demoMode, errorMessage, liveService } from '../services/workspace'
import { Flip } from './flip'
import { usePreferences } from '../hooks/Preferences'
import type { Document, FieldName } from '../services/contracts'
import { PageLoader, Skeleton } from '../components/Motion'
import { PreviewStage } from './PreviewStage'

const PdfPreview = lazy(() => import('./PdfPreview'))

const currency = new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' })

export function DocumentPreview({ document, highlight = false, quote, evidencePage, label = 'Source preview', onPageCount, samplePage }: {
  document: Document
  samplePage?: (close: () => void) => ReactNode
  quote?: string
  evidencePage?: number
  highlight?: boolean | FieldName
  label?: string
  onPageCount?: (count: number) => void
}) {
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(0)
  useEffect(() => { if (pageCount) onPageCount?.(pageCount) }, [onPageCount,pageCount])
  const [zoom, setZoom] = useState(100)
  const [fit, setFit] = useState<'page' | 'width'>('page')
  const [expanded, setExpanded] = useState(false)
  const viewer = useRef<HTMLDialogElement>(null)
  const expandButton = useRef<HTMLButtonElement>(null)
  const [url, setUrl] = useState('')
  const [aspect, setAspect] = useState(0)
  const [imageError, setImageError] = useState(false)
  const { reduced, preferences } = usePreferences()
  const before = useRef<ReturnType<typeof Flip.getState> | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const transition = useRef<ReturnType<typeof Flip.from> | null>(null)
  function toggle(next: boolean) {
    transition.current?.progress(1)
    if (frame.current && !reduced && preferences.motion !== 'subtle') {
      before.current = Flip.getState(frame.current)
    }
    setExpanded(next)
  }
  const [savedSource, setSavedSource] = useState<{ file?: File; text?: string }>()
  const [sourceError, setSourceError] = useState('')
  const [retry, setRetry] = useState(0)
  const { id, name, mimeType, kind } = document
  const cached = !!document.file || document.text !== undefined
  useEffect(() => {
    if (kind !== 'local' || demoMode || cached) return
    const controller = new AbortController()
    void liveService.source({ id, name, mimeType }, controller.signal).then(source => { if (!controller.signal.aborted) setSavedSource(source) }, error => {
      if (!controller.signal.aborted) setSourceError(errorMessage(error, 'Could not open the saved source.'))
    })
    return () => controller.abort()
  }, [id, name, mimeType, kind, cached, retry])

  const file = document.file ?? savedSource?.file
  const sourceText = document.text ?? savedSource?.text
  const match = quote && sourceText ? sourceText.indexOf(quote) : -1
  useEffect(()=>{
    if(evidencePage && evidencePage>0 && evidencePage<=pageCount)setPage(evidencePage)
    if(match>=0) viewer.current?.querySelector('mark')?.scrollIntoView({block:'nearest'})
  },[evidencePage,pageCount,match,quote])
  const original = kind === 'sample' ? document.original : undefined
  const pdf = file?.type === 'application/pdf' || (file?.name.toLowerCase().endsWith('.pdf') ?? false)
  useEffect(() => {
    if (!file || pdf) return
    const objectURL = URL.createObjectURL(file)
    setUrl(objectURL)
    return () => URL.revokeObjectURL(objectURL)
  }, [file, pdf])

  // Keep the same PDF canvas and page in the top layer and the inline viewer.
  useLayoutEffect(() => {
    const node = viewer.current
    if (!node || !expanded) return
    const button = expandButton.current
    node.open = false
    node.showModal()
    button?.focus({ preventScroll: true })
    return () => {
      node.close()
      node.open = true
      button?.focus({ preventScroll: true })
    }
  }, [expanded])

  useLayoutEffect(() => {
    if (!before.current || !frame.current || reduced) return
    const animation = Flip.from(before.current, { duration: .34, scale: true, ease: 'power3.inOut' })
    transition.current = animation
    before.current = null
    return () => { animation.progress(1).kill(); transition.current = null }
  }, [expanded, reduced])

  const preview = { fit, zoom }
  return <section className="viewer-slot" aria-label="Document preview">
    <dialog open ref={viewer} data-lenis-prevent className="panel viewer" aria-label={label}
      onCancel={event => { event.preventDefault(); toggle(false) }}>
      <div ref={frame} className="reader-frame">
        <div className="panel-head viewer-head">
          <h2 title={document.name}><FileText size={17} aria-hidden="true" /><span>{document.name}</span></h2>
          <div className={pdf && pageCount>1 ? 'viewer-page mono':'sr-only'}>
            {pdf && pageCount>1 && <button type="button" className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /></button>}
            <span aria-live="polite"><span className="sr-only">Page </span>{page} / {pdf ? pageCount || '–' : 1}</span>
            {pdf && pageCount>1 && <button type="button" className="icon-button" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage(page + 1)}><ChevronRight size={15} /></button>}
          </div>
          <div className="viewer-tools">
            {mimeType !== 'text/plain' && <>{(['page', 'width'] as const).map(mode => {
              const label = mode === 'page' ? 'Fit to page' : 'Fit to width'
              return <button key={mode} type="button" className="icon-button" title={label} aria-label={label}
                aria-pressed={fit === mode && zoom === 100} onClick={() => { setFit(mode); setZoom(100) }}>
                {mode === 'page' ? <Scaling size={16} /> : <MoveHorizontal size={16} />}
              </button>
            })}
            <button type="button" aria-label="Zoom out" title="Zoom out" className="icon-button" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus size={15} /></button>
            <span className={zoom===100?'sr-only':'mono'} aria-live="polite" title={'Relative to fit to ' + fit}>{zoom}%</span>
            <button type="button" aria-label="Zoom in" title="Zoom in" className="icon-button" disabled={zoom >= 400} onClick={() => setZoom(zoom + 25)}><Plus size={15} /></button>
            </>}
            <button ref={expandButton} type="button" className="icon-button" aria-expanded={expanded}
              title={expanded ? 'Exit expanded view' : 'Expand preview'} aria-label={expanded ? 'Exit expanded view' : 'Expand preview'}
              onClick={() => toggle(!expanded)}>
              <StateIcon icon={expanded ? Minimize2 : Maximize2} size={16} />
            </button>
          </div>
        </div>
        {pdf && file ? <Suspense fallback={<PageLoader/>}><PdfPreview file={file} page={page} onLoad={setPageCount} {...preview} /></Suspense> :
          <>
            {sourceError ? <div className="viewer-stage"><div><p role="alert">{sourceError}</p>
            <button type="button" className="text-link" onClick={() => { setSourceError(''); setRetry(value => value + 1) }}>Retry preview</button></div></div> :
            sourceText !== undefined ? <div className="viewer-stage" data-lenis-prevent tabIndex={0} role="region" aria-label="Document page"><pre className="input-preview saved-source-text">{match >= 0 && quote
              ? <>{sourceText.slice(0,match)}<mark>{quote}</mark>{sourceText.slice(match + quote.length)}</>
              : sourceText}</pre></div> :
            !file && kind === 'local' ? <PageLoader/> : <PreviewStage {...preview} tilt={!!samplePage && !expanded} aspect={original || samplePage ? .88 : aspect}>
              {samplePage ? samplePage(() => { if (expanded) toggle(false) }) : original && <div className="sample-sheet">
                <div><strong>INVOICE</strong><span className={highlight === 'invoiceId' ? 'marked' : undefined}>{original.invoiceId}</span></div>
                <p><span className={highlight === 'vendor' ? 'marked' : undefined}>{original.vendor}</span></p><small>SYNTHETIC SAMPLE</small>
                <hr />
                {(['subtotal', 'tax', 'total'] as const).map((field) => <p key={field}>
                  <span>{field.charAt(0).toUpperCase() + field.slice(1)}</span>
                  <b className={highlight === true ? 'example-evidence' : highlight === field ? 'marked' : undefined}>{currency.format(Number(original?.[field]))}</b>
                </p>)}
              </div>}
              {file && !aspect && !imageError && <Skeleton kind="page" label="Opening image…"/>}
              {file && imageError && <p role="alert">This image could not be decoded.</p>}
              {file && url && !imageError && <img className={aspect ? 'handoff' : 'media-wait'} src={url} alt={file.name}
                onLoad={({ currentTarget }) => setAspect(currentTarget.naturalWidth / currentTarget.naturalHeight)}
                onError={() => setImageError(true)} />}
            </PreviewStage>}
          </>}
      </div>
    </dialog>
  </section>
}
