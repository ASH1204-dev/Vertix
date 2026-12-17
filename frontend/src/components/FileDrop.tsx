import { useEffect, useEffectEvent, useState } from 'react'

export function FileDrop({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  const receive = useEffectEvent(onFiles)
  useEffect(() => {
    const reset = () => setOver(false)
    function handle(event: DragEvent) {
      const data = event.dataTransfer
      if (!data?.types.includes('Files')) return
      event.preventDefault()
      if (document.querySelector('dialog:modal')) return reset()
      if (event.type === 'drop') {
        reset()
        if (data.files.length) receive(Array.from(data.files))
      } else setOver(true)
    }
    const leave = (event: DragEvent) => { if (!event.relatedTarget) reset() }
    window.addEventListener('dragover', handle)
    window.addEventListener('drop', handle)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragend', reset)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('dragover', handle)
      window.removeEventListener('drop', handle)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragend', reset)
      window.removeEventListener('blur', reset)
    }
  }, [])
  return over ? <div role="status" className="file-overlay">Drop a PDF or image here</div> : null
}
