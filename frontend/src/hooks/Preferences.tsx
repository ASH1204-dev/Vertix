import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useMedia } from './useMedia'

export type Preferences = { motion: 'system' | 'subtle' | 'reduced'; density: 'comfortable' | 'compact'; model: string }
const defaults: Preferences = { motion: 'system', density: 'comfortable', model: 'llama3.2' }
const key = 'vertix-preferences-v1'
const Context = createContext<{ preferences: Preferences; update: (values: Partial<Preferences>) => void; reduced: boolean }>({
  preferences: defaults, update: () => {}, reduced: false,
})

function readPreferences(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Preferences>
    return {
      motion: value.motion === 'reduced' || value.motion === 'subtle' ? value.motion : 'system',
      density: value.density === 'compact' ? 'compact' : 'comfortable',
      model: typeof value.model === 'string' && /^[\w./:-]{1,100}$/.test(value.model) ? value.model : defaults.model,
    }
  } catch { return defaults }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(readPreferences)
  const system = useMedia('(prefers-reduced-motion: reduce)')
  const reduced = system || preferences.motion === 'reduced'
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(preferences)) } catch { /* Storage may be unavailable. */ }
    document.documentElement.dataset.motion = reduced ? 'reduced' : preferences.motion
    document.documentElement.dataset.density = preferences.density
  }, [preferences, reduced])
  return <Context.Provider value={{ preferences, update: (values) => setPreferences((current) => ({ ...current, ...values })), reduced }}>{children}</Context.Provider>
}

export const usePreferences = () => useContext(Context)
