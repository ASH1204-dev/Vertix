import { guestIdentity, expireGuest } from './guest'
import { demoService } from './demo'
import { createHttpService } from './http'
import { onlineIdentity, onlineMode } from './onlineSession'
import type { Document, WorkspaceService } from './contracts'

export const demoMode = import.meta.env.VITE_WORKSPACE_MODE === 'demo'
const localBrowser = typeof location !== 'undefined' && ['localhost','127.0.0.1'].includes(location.hostname)
const endpoint = import.meta.env.VITE_API_BASE_URL || (onlineMode ? '' : 'http://127.0.0.1:8000/api/v1')
export const liveService = createHttpService(onlineMode || localBrowser ? endpoint : '', onlineMode ? {
  session:()=>onlineIdentity() ?? guestIdentity(),
  unauthorized:expireGuest,
  consent:() => window.confirm('Groq will receive extracted text from this document. Continue only if it is non-sensitive, contains no personal or confidential data, and you have permission to share it.'),
} : undefined)
export { onlineMode }
export const uploadService: WorkspaceService = demoMode ? demoService : liveService
export const serviceFor = (document: Document): WorkspaceService =>
  document.kind === 'sample' || demoMode ? demoService : liveService
export const liveFiles = '.pdf,.png,.jpg,.jpeg,.txt'

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}
