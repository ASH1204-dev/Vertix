import type { SavedDraft, TransformationFormat } from '../services/contracts'
import { liveService } from '../services/workspace'
import { downloadFile } from './organizeText'

export async function downloadSavedDraft(record: Pick<SavedDraft, 'id' | 'revision' | 'name' | 'incomplete' | 'target'>,
  format: TransformationFormat, page: number, signal: AbortSignal) {
  const file = await liveService.downloadDraft(record.id, record.revision, format, page, signal)
  signal.throwIfAborted()
  const suffix = record.incomplete ? '-draft' : ''
  const imagePage = format === 'jpeg' || format === 'png' ? '-page-' + page : ''
  const extension = format === 'jpeg' ? 'jpg' : format
  const safeName = record.name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').replace(/[. ]+$/, '') || record.target
  downloadFile(safeName + suffix + imagePage + '.' + extension, file)
}
