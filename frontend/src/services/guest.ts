import { onlineIdentity, onlineMode, subscribeOnline } from './onlineSession'
import { apiUrl } from './http'

export type Product = 'archive' | 'studio'
type Prompt = {product:Product; busy:boolean; error?:string; file?:File}
const listeners = new Set<() => void>()
let prompt:Prompt | undefined
let resolve: ((ok:boolean)=>void) | undefined
let pending:Promise<boolean> | undefined
let attempt:AbortController | undefined
let current:{token:string; owner:string; signal:AbortSignal; end:number} | undefined
let boundary = new AbortController()
let expiry:number | undefined
const base = apiUrl(import.meta.env.VITE_API_BASE_URL ?? '',true)

export function subscribePrompt(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
export const getPrompt = ()=>prompt
function show(next?:Prompt){
  prompt=next
  for(const listener of listeners) listener()
}
export const guestMode=()=>onlineMode&&!onlineIdentity()
export const guestIdentity=()=>current && current.end > Date.now() ? current : undefined
export function ensureGuest(product:Product,file?:File):Promise<boolean>{
  if(!guestMode()||guestIdentity())return Promise.resolve(true)
  if(pending)return pending
  pending=new Promise(done=>{resolve=done})
  show({product,file,busy:false})
  return pending
}
// Only hold a file explicitly chosen before same-tab sign-in. Never upload
// it automatically or persist it to a browser store.
let resume: File | undefined
let timeout:number|undefined
let unsubscribe:(()=>void)|undefined
const uploadListeners=new Set<()=>void>()
export function subscribeUpload(notify:()=>void){
  uploadListeners.add(notify)
  return ()=>{uploadListeners.delete(notify)}
}
export const pendingUpload=()=>resume
export function discardUpload(){
  resume=undefined
  clearTimeout(timeout)
  window.removeEventListener('pagehide',discardUpload)
  unsubscribe?.()
  unsubscribe=undefined
  for(const listener of uploadListeners)listener()
}
export function signInInstead(){
  discardUpload()
  if(prompt?.file){
    resume=prompt.file
    timeout=window.setTimeout(discardUpload,600000)
    window.addEventListener('pagehide',discardUpload,{once:true})
    unsubscribe=subscribeOnline(()=>{if(!onlineIdentity())discardUpload()})
  }
  closePrompt()
}
export function closePrompt(ok=false){
  attempt?.abort()
  attempt=undefined
  resolve?.(ok)
  resolve=undefined
  pending=undefined
  show()
}

function forget(){
  const old=current
  if(!old)return
  clearTimeout(expiry)
  current=undefined
  boundary.abort()
  boundary=new AbortController()
  if(base) void fetch(base+'/guest/session',{method:'DELETE',headers:{Authorization:'Bearer '+old.token},
    redirect:'error',credentials:'omit',keepalive:true}).catch(()=>{})
}
if(onlineMode)subscribeOnline(()=>{closePrompt();forget()})

export function expireGuest(owner:string){
  if(owner===current?.owner)forget()
}

export async function beginGuest(){
  if(!prompt||attempt||!guestMode())return
  const {product,file}=prompt
  const task=new AbortController()
  attempt=task
  show({product,file,busy:true})
  try{
    if(!base)throw new Error()
    const res=await fetch(base+'/guest/session',{method:'POST',cache:'no-store',redirect:'error',credentials:'omit',
      headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.any([task.signal,AbortSignal.timeout(95000)])})
    if(res.status===429){show({product,file,busy:false,error:'Guest capacity is full. Please try again later.'});return}
    if(!res.ok)throw new Error()
    const {token,expiresIn}=await res.json()
    if(typeof token!=='string'||!token||!Number.isFinite(expiresIn)||expiresIn<1)throw new Error()
    if(task.signal.aborted||!guestMode())return
    forget()
    const ttl=Math.min(expiresIn,1800)*1000
    current={owner:crypto.randomUUID(),token,end:Date.now()+ttl,signal:boundary.signal}
    expiry=window.setTimeout(forget,ttl)
    closePrompt(true)
  }catch{
    if(!task.signal.aborted)show({product,file,busy:false,error:'The service may be waking up. Try again in a moment.'})
  }finally{if(attempt===task)attempt=undefined}
}
