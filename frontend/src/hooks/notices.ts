export type Notice = { text:string; error:boolean }
export const notices = new EventTarget()
export function notify(text:string, error = false) {
  notices.dispatchEvent(new CustomEvent('notice',{detail:{text,error}}))
}
