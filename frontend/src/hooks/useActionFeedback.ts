import { useEffect, useRef, useState } from 'react'

export function useActionFeedback<T = string>() {
  const [completed, setCompleted] = useState<T>()
  const timer = useRef<number>(undefined)

  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearTimeout(timer.current)
    }
  }, [])

  function clear() {
    window.clearTimeout(timer.current)
    setCompleted(undefined)
  }

  function complete(value: T) {
    if (!mounted.current) return
    window.clearTimeout(timer.current)
    setCompleted(value)
    timer.current = window.setTimeout(() => setCompleted(undefined), 1600)
  }

  return { completed, clear, complete }
}
