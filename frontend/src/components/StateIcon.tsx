import { useEffect, useState } from 'react'
import { Search, X } from 'lucide'
import { MorphIcon } from 'morphicons/react'
import type { MorphIconProps } from 'morphicons/react'
import { usePreferences } from '../hooks/Preferences'

type Props = Pick<MorphIconProps, 'size' | 'strokeWidth'> & { icon: NonNullable<MorphIconProps['icon']> }

export function StateIcon(props: Props) {
  const { reduced, preferences } = usePreferences()
  return <MorphIcon {...props} spring="snappy"
    reducedMotion={reduced || preferences.motion === 'subtle' ? 'always' : 'user'} />
}

export function SearchCloseIcon({ animate }: { animate: boolean }) {
  const { reduced, preferences } = usePreferences()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!animate || reduced || preferences.motion === 'subtle') return
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [animate, reduced, preferences.motion])
  return <StateIcon icon={ready || !animate || reduced || preferences.motion === 'subtle' ? X : Search} size={18} />
}
