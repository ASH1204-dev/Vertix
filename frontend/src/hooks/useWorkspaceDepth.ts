import { useEffect, useRef } from 'react'
import { animate, spring } from 'animejs'
import { usePreferences } from './Preferences'
import { useMedia } from './useMedia'

const options = [
  '.workspace-sidebar nav > a', '.advanced-toggle', '.document-list > li',
  '.command-results a', '.pipeline-nodes button', '.segmented button',
  '.quick-start .button:not(.magnet)', '.drop-zone .button', '.flow-output .button',
  '.overview-activity summary', '.shelf-sources li', '.history-card',
].join(', ')

export function useWorkspaceDepth() {
  const root = useRef<HTMLDivElement>(null)
  const { reduced, preferences } = usePreferences()
  const fine = useMedia('(hover: hover) and (pointer: fine)')

  useEffect(() => {
    const area = root.current
    if (!area || reduced || !fine) return
    const strength = preferences.motion === 'subtle' ? .55 : 1
    const tracks = new Map<HTMLElement, ReturnType<typeof animate>>()
    const option = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>(options) : null
    let hovered: HTMLElement | null = null

    function pose(item: HTMLElement, state: 'raised' | 'pressed' | 'rest') {
      tracks.get(item)?.cancel()
      const raised = state === 'raised'
      const pressed = state === 'pressed'
      // Keep the scaled footprint inside the group's gutters, even in long rows.
      const growth = Math.min(.028, 8 / item.offsetWidth) * strength
      if (state === 'rest') delete item.dataset.elevation
      else item.dataset.elevation = state
      const track = animate(item, {
        scale: raised ? 1 + growth : pressed ? 1 - growth / 2 : 1,
        y: raised ? -2.5 * strength : 0,
        ...(pressed ? { duration: 98, ease: 'outQuad' } : { ease: spring({ stiffness: 350, damping: 31, mass: .9 }) }),
        onComplete: () => {
          if (state === 'rest') {
            item.style.removeProperty('transform')
            tracks.delete(item)
          }
        },
      })
      tracks.set(item, track)
    }

    const reset = () => {
      if (hovered) pose(hovered, 'rest')
      hovered = null
    }
    const over = (event: PointerEvent) => {
      const next = option(event.target)
      if (event.pointerType === 'touch' || next === hovered || !next || next.matches(':disabled')) return
      reset()
      hovered = next
      pose(next, 'raised')
    }
    const out = (event: PointerEvent) => {
      if (hovered && option(event.relatedTarget) !== hovered) reset()
    }
    const press = (event: PointerEvent) => {
      if (hovered && event.button === 0 && option(event.target) === hovered) pose(hovered, 'pressed')
    }
    const release = () => {
      if (hovered?.dataset.elevation === 'pressed') pose(hovered, 'raised')
    }
    area.addEventListener('pointerover', over)
    area.addEventListener('pointerout', out)
    area.addEventListener('pointerdown', press)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', reset)
    window.addEventListener('blur', reset)
    return () => {
      area.removeEventListener('pointerover', over)
      area.removeEventListener('pointerout', out)
      area.removeEventListener('pointerdown', press)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', reset)
      window.removeEventListener('blur', reset)
      for (const [item, track] of tracks) {
        track.cancel()
        item.style.removeProperty('transform')
        delete item.dataset.elevation
      }
    }
  }, [fine, reduced, preferences.motion])

  return root
}
