import { expect, test, vi } from 'vitest'
import type { SavedDraft, TransformationDraft } from '../src/services/contracts'
import { DraftSessions } from '../src/services/draftSessions'
import { ApiRequestError } from '../src/services/http'

function draft(title: string): TransformationDraft {
  return {
    target:'report', fields:[{ key:'title', label:'Title', type:'text', required:true, locked:true,
      calculated:false, value:title, origin:'manual' }],
    tables:[], findings:[], warnings:[], reference_totals:{}, incomplete:false,
  }
}

function record(edited: TransformationDraft, revision = 1): SavedDraft {
  return { id:'local', source_id:null, source_name:null, name:'Report', target:'report', status:'ready', incomplete:false,
    revision, schema_version:1, created_at:'2026-12-16', modified_at:'2026-12-16', exported_at:null, draft:edited, original:null }
}

test('debounces edits and serializes writes made during an active save', async () => {
  vi.useFakeTimers()
  const accepted: { draft: TransformationDraft; revision: number }[] = []
  const save = vi.fn(async (_id: string, current: TransformationDraft, revision: number) => {
    accepted.push({ draft:current, revision })
    await new Promise(resolve => setTimeout(resolve,100))
    return record(current,revision+1)
  })
  const controller = new DraftSessions({ saveDraft:save, getDraft:async () => record(draft('Initial')) }, 50)
  try {
    controller.adopt(record(draft('Initial')))
    controller.modify('local',draft('One'))
    controller.modify('local',draft('Two'))
    await vi.advanceTimersByTimeAsync(50)
    expect(save).toHaveBeenCalledTimes(1)
    controller.modify('local',draft('Three'))
    controller.modify('local',draft('Four'))
    await vi.advanceTimersByTimeAsync(250)
    expect(accepted.map(item => [item.revision,item.draft.fields[0].value])).toEqual([[1,'Two'],[2,'Four']])
    expect(controller.snapshot('local')?.phase).toBe('saved')
    expect(controller.hasChanges()).toBe(false)
  } finally { controller.dispose(); vi.useRealTimers() }
})

test('a retry replays the same mutation before sending subsequent edits', async () => {
  let lost = true
  const tokens: string[] = []
  const controller = new DraftSessions({
    getDraft:async () => record(draft('Initial')),
    saveDraft:async (_id, current, rev, token) => {
      tokens.push(token)
      if (lost) { lost = false; throw new Error('Confirmation lost') }
      return record(current, rev+1)
    },
  })
  controller.adopt(record(draft('Initial')))
  controller.modify('local',draft('First save'))
  await expect(controller.flush('local')).rejects.toThrow('Confirmation')
  controller.modify('local',draft('Newest edit'))
  const saved = await controller.flush('local')
  expect(saved.draft.fields[0].value).toBe('Newest edit')
  expect(tokens[0]).toBe(tokens[1])
  expect(tokens[2]).not.toBe(tokens[1])
  expect(saved.revision).toBe(3)
  controller.dispose()
})

test('a conflict stops automatic writes until the user chooses to load or replace the saved fields', async () => {
  const remote = record(draft('Other tab'),2)
  const save = vi.fn(async () => {
    throw new ApiRequestError('Conflict',409)
  })
  const controller = new DraftSessions({ getDraft:async () => remote, saveDraft:save })
  controller.adopt(record(draft('Initial')))
  controller.modify('local',draft('Local edit'))
  await expect(controller.flush('local')).rejects.toThrow('Conflict')
  controller.modify('local',draft('Kept in memory'))
  await expect(controller.flush('local')).rejects.toThrow('Conflict')
  expect(save).toHaveBeenCalledTimes(1)
  expect(controller.snapshot('local')?.draft.fields[0].value).toBe('Kept in memory')
  await controller.resolve('local',false)
  expect(controller.snapshot('local')?.draft.fields[0].value).toBe('Other tab')
  expect(controller.snapshot('local')?.phase).toBe('saved')
})
