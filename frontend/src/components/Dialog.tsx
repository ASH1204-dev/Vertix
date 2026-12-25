import { useLayoutEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { X } from 'lucide-react'
import { useTiming } from '../hooks/motion'

type Props = {
  title:string
  children:ReactNode
  onClose:()=>void
  busy?:boolean
  closeIcon?: ReactNode
  trigger?:RefObject<HTMLElement | null>
}

export function Dialog({ title, children, onClose, busy = false, closeIcon, trigger }:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const closing = useRef<Animation | null>(null)
  const { duration,subtle } = useTiming()

  useLayoutEffect(() => {
    const node = dialog.current!
    const origin = trigger?.current ?? document.activeElement
    const button = origin?.getBoundingClientRect()
    node.showModal()
    if (button) {
      const rect = node.getBoundingClientRect()
      const x = button.left + button.width/2 - rect.left
      const y = button.top + button.height/2 - rect.top
      node.style.transformOrigin = x+'px '+y+'px'
    }
    node.querySelector<HTMLInputElement>('input:not([type=hidden]),textarea')?.focus()
    return () => { closing.current?.cancel(); node.close() }
  },[trigger])

  function dismiss() {
    const node = dialog.current!
    if (busy || closing.current) return
    if (!duration) { node.close(); return }
    const exit = node.animate([{opacity:1},{opacity:0,transform:subtle ? 'none' : 'scale(.96)'}],
      {duration:duration*560,easing:'ease-in',fill:'forwards'})
    closing.current = exit
    exit.onfinish = () => node.close()
  }

  return <dialog className="dialog" ref={dialog} aria-label={title} aria-busy={busy} onClose={onClose}
    onCancel={event => { event.preventDefault(); dismiss() }} data-lenis-prevent>
    <div className="panel-head"><h2>{title}</h2><button className="icon-button" type="button" disabled={busy} onClick={dismiss} aria-label="Close dialog">{closeIcon ?? <X size={18} />}</button></div>
    <div className="panel-body">{children}</div>
  </dialog>
}
