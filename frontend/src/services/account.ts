import { createClient } from '@supabase/supabase-js'
import type { Session } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import type { Database } from '../../../supabase/generated/database.types'
import { setOnlineIdentity } from './onlineSession'

function cloudConfig() {
  if (import.meta.env.VITE_WORKSPACE_MODE === 'demo') return
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return
  try {
    const origin = new URL(url)
    if (origin.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(origin.hostname) ||
      origin.username || origin.password || origin.port || origin.pathname !== '/' || origin.search || origin.hash) return
    if (!key.startsWith('sb_publishable_')) {
      const parts = key.split('.')
      if (parts.length !== 3 || JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))).role !== 'anon') return
    }
    return { url:origin.origin, key }
  } catch { return }
}

// The client removes the URL fragment during initialization. Its initial
// session can arrive before the recovery event. Keep this session out of
// the workspace until the password update has actually succeeded.
const recoveringAtLoad = typeof window !== 'undefined' &&
  new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
const config = cloudConfig()
export const supabase = config && createClient<Database>(config.url, config.key, {
  auth:{ persistSession:false, autoRefreshToken:true, detectSessionInUrl:true, flowType:'implicit' },
})

let account: { session: Session | null; recovery: boolean; ready:boolean } = { session:null, recovery:false, ready:!supabase }
const listeners = new Set<() => void>()
const snapshot = () => account
function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => { listeners.delete(callback) }
}
const authChange = supabase?.auth.onAuthStateChange((event, session) => {
  const recovery = event === 'PASSWORD_RECOVERY' ||
    (event === 'INITIAL_SESSION' && !!session && recoveringAtLoad) ||
    (!!session && account.recovery && event !== 'USER_UPDATED' && event !== 'SIGNED_IN')
  account = { session, recovery, ready:true }
  const verified = session && !recovery && session.user.email_confirmed_at && !session.user.is_anonymous
  setOnlineIdentity(verified ? session.user.id : undefined, verified ? session.access_token : undefined)
  for (const callback of listeners) callback()
})
if (import.meta.hot) import.meta.hot.dispose(() => authChange?.data.subscription.unsubscribe())

export function useAccount() { return useSyncExternalStore(subscribe, snapshot) }
