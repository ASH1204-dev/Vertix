import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import type { Document } from '../services/contracts'

export type InputSource = { kind: 'file'; document: Document } | { kind: 'text'; text: string } | { kind: 'example' }
const IntakeContext = createContext<{ source: InputSource | null; setSource: (source: InputSource | null) => void }>({
  source: null, setSource: () => {},
})

export function IntakeProvider({ children }: { children: ReactNode }) {
  const [source, setSource] = useState<InputSource | null>(null)
  return <IntakeContext.Provider value={{ source, setSource }}>{children}</IntakeContext.Provider>
}

export const useIntake = () => useContext(IntakeContext)
