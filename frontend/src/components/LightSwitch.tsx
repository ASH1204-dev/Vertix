import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'

export function readLight() {
  try { return localStorage.getItem('vertix-light') === 'dusk' ? 'dusk' : 'atlas' }
  catch { return 'atlas' }
}

export function setLight(next:'atlas'|'dusk') {
  document.documentElement.dataset.experience = next
  const tint = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (tint) tint.content = next === 'atlas' ? '#f2f3ec' : '#172928'
}

export function LightSwitch() {
  const [light, change] = useState(readLight)
  const dark = light === 'dusk'
  const label = dark ? 'Switch to daylight' : 'Switch to dusk'
  return <button type="button" className="light-switch" title={label} aria-label={label}
    onClick={() => {
      const next = dark ? 'atlas' : 'dusk'
      change(next)
      setLight(next)
      try { localStorage.setItem('vertix-light', next) } catch { /* Session only. */ }
    }}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>
}
