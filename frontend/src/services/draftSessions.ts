import { useCallback, useSyncExternalStore } from 'react'
import type { SavedDraft, TransformationDraft } from './contracts'
import { ApiRequestError } from './http'
import { errorMessage, liveService } from './workspace'
import { onlineMode, subscribeOnline } from './onlineSession'

type DraftApi = Pick<typeof liveService, 'getDraft' | 'saveDraft'>
type SavePhase = 'saved' | 'saving' | 'failed'

export type DraftSession = {
  record: SavedDraft
  draft: TransformationDraft
  phase: SavePhase
  error?: string
  conflict?: boolean
}

type Submission = { draft: TransformationDraft; revision: number; nonce: string }
type Slot = {
  snapshot: DraftSession
  timer?: ReturnType<typeof setTimeout>
  flight?: Promise<SavedDraft>
  submission?: Submission
  resolving?: boolean
}

export class DraftSessions {
  private slots = new Map<string, Slot>()
  private listeners = new Set<() => void>()

  constructor(private api: DraftApi, private delay = 550) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  snapshot = (id: string) => this.slots.get(id)?.snapshot

  private emit() { for (const listener of this.listeners) listener() }

  private set(slot: Slot, snapshot: DraftSession) {
    slot.snapshot = snapshot
    this.emit()
  }

  hasChanges = () => [...this.slots.values()].some(slot => slot.snapshot.phase !== 'saved')

  adopt(record: SavedDraft) {
    const current = this.slots.get(record.id)
    if (current && (current.snapshot.phase !== 'saved' || current.snapshot.record.revision > record.revision)) return
    const snapshot: DraftSession = { record, draft:record.draft, phase:'saved' }
    if (current) this.set(current, snapshot)
    else {
      this.slots.set(record.id, { snapshot })
      this.emit()
    }
  }

  modify(id: string, draft: TransformationDraft) {
    const slot = this.slots.get(id)
    if (!slot) return
    clearTimeout(slot.timer)
    if (slot.snapshot.conflict) {
      this.set(slot, { ...slot.snapshot, draft })
      return
    }
    this.set(slot, { record:slot.snapshot.record, draft, phase:'saving' })
    slot.timer = setTimeout(() => { void this.flush(id).catch(() => {}) }, this.delay)
  }

  private async pump(id: string, slot: Slot): Promise<SavedDraft> {
    while (slot.snapshot.draft !== slot.snapshot.record.draft || slot.submission) {
      const submission = slot.submission ?? {
        draft:slot.snapshot.draft, revision:slot.snapshot.record.revision, nonce:crypto.randomUUID(),
      }
      slot.submission = submission
      this.set(slot, { ...slot.snapshot, phase:'saving', error:undefined, conflict:false })
      try {
        const record = await this.api.saveDraft(id, submission.draft, submission.revision, submission.nonce)
        slot.submission = undefined
        const changedWhileSaving = slot.snapshot.draft !== submission.draft
        this.set(slot, { record, draft:changedWhileSaving ? slot.snapshot.draft : record.draft,
          phase:changedWhileSaving ? 'saving' : 'saved' })
      } catch (error) {
        if (error instanceof ApiRequestError && [400,404,413,422].includes(error.status)) slot.submission = undefined
        this.set(slot, {
          ...slot.snapshot, phase:'failed', error:errorMessage(error, 'Could not save your changes.'),
          conflict:error instanceof ApiRequestError && error.status === 409,
        })
        throw error
      }
    }
    return slot.snapshot.record
  }

  flush(id: string): Promise<SavedDraft> {
    const slot = this.slots.get(id)
    if (!slot) return Promise.reject(new Error('Open the document before saving.'))
    clearTimeout(slot.timer)
    if (slot.flight) return slot.flight
    if (slot.snapshot.conflict) return Promise.reject(new Error(slot.snapshot.error))
    slot.flight = this.pump(id, slot).finally(() => { slot.flight = undefined })
    return slot.flight
  }

  async resolve(id: string, keepEdits: boolean) {
    const slot = this.slots.get(id)
    if (!slot || slot.resolving || slot.flight || !slot.snapshot.conflict) return
    slot.resolving = true
    try {
      const latest = await this.api.getDraft(id)
      const draft = keepEdits ? slot.snapshot.draft : latest.draft
      slot.submission = undefined
      this.set(slot, { record:latest, draft, phase:keepEdits ? 'saving' : 'saved' })
      if (keepEdits) await this.flush(id)
    } finally { slot.resolving = false }
  }

  forget(id: string) {
    clearTimeout(this.slots.get(id)?.timer)
    this.slots.delete(id)
    this.emit()
  }

  clear() {
    this.dispose()
    this.slots.clear()
    this.emit()
  }

  dispose() { for (const slot of this.slots.values()) clearTimeout(slot.timer) }
}

export const draftSessions = new DraftSessions(liveService)
const unsubscribeOnline = onlineMode ? subscribeOnline(() => draftSessions.clear()) : undefined

function confirmPendingEdits(event: BeforeUnloadEvent) {
  if (draftSessions.hasChanges()) {
    event.preventDefault()
    event.returnValue = true
  }
}

if (typeof window !== 'undefined') window.addEventListener('beforeunload', confirmPendingEdits)
if (import.meta.hot) import.meta.hot.dispose(() => {
  unsubscribeOnline?.()
  if (typeof window !== 'undefined') window.removeEventListener('beforeunload', confirmPendingEdits)
  draftSessions.dispose()
})

export function useDraftSession(id: string) {
  const snapshot = useCallback(() => draftSessions.snapshot(id), [id])
  return useSyncExternalStore(draftSessions.subscribe, snapshot)
}
