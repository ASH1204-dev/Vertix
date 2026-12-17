type Identity = { owner: string; token: string; signal: AbortSignal }

export const onlineMode = import.meta.env.VITE_WORKSPACE_MODE === 'online'
let identity: Identity | undefined
let boundary = new AbortController()
let generation = 0
const listeners = new Set<() => void>()

export const onlineIdentity = () => identity
export const onlineGeneration = () => generation
export function subscribeOnline(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function setOnlineIdentity(owner: string | undefined, token: string | undefined) {
  if (!onlineMode) return
  const changed = identity?.owner !== owner
  if (changed) {
    boundary.abort()
    boundary = new AbortController()
    generation += 1
  }
  identity = owner && token ? { owner, token, signal:boundary.signal } : undefined
  if (changed) for (const listener of listeners) listener()
}
