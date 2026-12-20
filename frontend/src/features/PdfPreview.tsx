import { useEffect, useRef, useState } from 'react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Skeleton, PageLoader } from '../components/Motion'
import { PreviewStage } from './PreviewStage'
import type { ViewOptions } from './PreviewStage'

GlobalWorkerOptions.workerSrc = pdfWorker

function PageCanvas({ source, ...view }: ViewOptions & { source: PDFPageProxy }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState(false)
  const [ready,setReady] = useState(false)
  const size = source.getViewport({ scale: 1 })

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let timer: number
    let render: RenderTask | undefined
    let active = true
    // Fit instantly with CSS. Rasterize once dimensions settle, capping large pages.
    const observer = new ResizeObserver(([entry]) => {
      window.clearTimeout(timer)
      render?.cancel()
      const { width } = entry.contentRect
      if (!width) return
      timer = window.setTimeout(() => {
        const scale = Math.min(
          width * Math.min(window.devicePixelRatio || 1, 2) / size.width,
          8192 / Math.max(size.width, size.height),
          Math.sqrt(12_000_000 / (size.width * size.height)),
        )
        const viewport = source.getViewport({ scale })
        element.width = Math.max(1, Math.ceil(viewport.width))
        element.height = Math.max(1, Math.ceil(viewport.height))
        render = source.render({ canvas: element, viewport })
        void render.promise.then(() => { if (active) setReady(true) }).catch((reason: Error) => {
          if (active && reason.name !== 'RenderingCancelledException') setError(true)
        })
      }, 90)
    })
    observer.observe(element)
    return () => { active = false; window.clearTimeout(timer); observer.disconnect(); render?.cancel() }
  }, [source, size.height, size.width])

  return <PreviewStage {...view} aspect={size.width / size.height}>
    {error ? <p role="alert">Could not render this page.</p> :
      <>
      {!ready && <Skeleton kind="page" label="Rendering PDF…"/>}
      <canvas className={ready ? 'handoff' : 'media-wait'} ref={canvas} aria-label={'Preview of page ' + source.pageNumber} /></>}
  </PreviewStage>
}

type Props = ViewOptions & { file: File; page: number; onLoad: (pages: number) => void }

export default function PdfPreview({ file, page, onLoad, ...view }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [source, setSource] = useState<PDFPageProxy>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let task: ReturnType<typeof getDocument> | undefined
    void file.arrayBuffer().then(async (bytes) => {
      if (!active) return
      task = getDocument({
        data: new Uint8Array(bytes),
        enableXfa: false,
        maxImageSize: 24_000_000,
        canvasMaxAreaInBytes: 48_000_000,
      })
      const next = await task.promise
      if (active) {
        onLoad(next.numPages)
        setPdf(next)
      }
    }).catch(() => {
      if (active) setError('Could not open this PDF. It may be damaged or password protected.')
    })
    return () => { active = false; void task?.destroy().catch(() => {}) }
  }, [file, onLoad])

  useEffect(() => {
    if (!pdf) return
    let active = true
    void pdf.getPage(page).then(next => {
      if (active) { setSource(next); setError('') }
    }).catch(() => { if (active) setError('Could not render this page.') })
    return () => { active = false }
  }, [pdf, page])

  return source?.pageNumber === page && !error
    ? <PageCanvas source={source} {...view} />
    : error ? <div className="viewer-stage"><p role="alert">{error}</p></div> : <PageLoader/>
}
