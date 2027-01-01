import { subscribeOnline } from '../../services/onlineSession'
import type { Input } from './generation'

// Only carry the unsubmitted source across an explicit same-tab sign-in.
// Never carry consent, slides, a guest token, or a private user's content.
let pending: { input:Input; videos:boolean } | undefined
let expiry:number | undefined
let unsubscribe:(()=>void) | undefined

export function releaseBrief(){
  pending=undefined
  window.clearTimeout(expiry)
  window.removeEventListener('pagehide',releaseBrief)
  unsubscribe?.()
  unsubscribe=undefined
}

export function keepBrief(input:Input,videos:boolean){
  releaseBrief()
  pending={input,videos}
  let entered=false
  unsubscribe=subscribeOnline(()=>{
    if(entered)releaseBrief()
    entered=true
  })
  expiry=window.setTimeout(releaseBrief,10*60_000)
  window.addEventListener('pagehide',releaseBrief,{once:true})
}

export function recallBrief(){return pending}
