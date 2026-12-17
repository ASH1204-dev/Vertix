import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export function Dialog({ title, children, onClose, busy = false }: { title: string; children: ReactNode; onClose: () => void; busy?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => { node?.close() }
  }, [])
  return <dialog className="dialog" ref={dialog} aria-label={title} aria-busy={busy} onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault() }} data-lenis-prevent>
    <div className="panel-head"><h2>{title}</h2><button className="icon-button" type="button" disabled={busy} onClick={() => dialog.current?.close()} aria-label="Close dialog"><X size={18} /></button></div>
    <div className="panel-body">{children}</div>
  </dialog>
}
