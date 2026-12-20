export const processingStages = ['Ingest', 'Parse', 'OCR', 'Extract', 'Validate', 'Store'] as const
export type PipelineStage = typeof processingStages[number]
export type DocumentStatus = 'Ready' | 'Pending review' | 'Local file' | 'Online file' | 'Accepted' | 'Rejected'
export type FieldName = 'invoiceId' | 'vendor' | 'subtotal' | 'tax' | 'total'
export type Fields = Record<FieldName, string>
export type ReviewDecision = 'Accepted' | 'Rejected'
export type Review = { id?: string; decision: ReviewDecision; notes: string; fields: Fields; date: string }
export type Document = {
  id: string
  name: string
  added: string
  status: DocumentStatus
  kind: 'sample' | 'local'
  file?: File
  text?: string
  mimeType?: string
  bytes?: number
  processingStatus?: 'unprocessed' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  duplicate?: boolean
  reportVersion?: string
  original?: Fields
  fields?: Fields
  reviews: Review[]
}
export type ExtractionReport = {
  documentId: string
  kind: 'invoice' | 'receipt' | 'general'
  mode: 'live'
  fields: Fields
  data: Record<string, unknown>
  custom: { key: string; value: string }[]
  evidence: Partial<Record<string, { page: number; quote: string }>>
  issues: { field: string; status: 'missing' | 'invalid' | 'review'; message: string }[]
  fieldStatus: Record<string, 'extracted' | 'missing' | 'invalid' | 'review'>
  pages: { page: number; text: string; source: 'pdf_text' | 'ocr' | 'pasted' }[]
  model: string
  inferenceMs: number
  elapsedMs: number
}
export type Models = { available: boolean; model: string; models: string[] }
export type OCRStatus = { available: boolean; version: string | null; languages: string[] }
export type CloudDocument = { id: string; storagePath: string; status: 'available' }

export type ValidationIssue = { field: FieldName; message: string }
export type PipelineEvent = { stage: PipelineStage; progress: number; message: string }
export type Status = { mode: 'demo' | 'live'; api: boolean; model: boolean; auth: boolean; cloud: boolean }
export type Evaluation = { field: string; accuracy: number; precision: number; recall: number }
export type PipelineResult = { documentId: string; fields: Fields; mode: 'demo' | 'live'; draft?: TransformationDraft | null; draftId?: string | null }

export interface WorkspaceService {
  upload(file: File, signal?: AbortSignal): Promise<Document>
  process(document: Document, options: { signal: AbortSignal; onProgress: (event: PipelineEvent) => void; simulateFailure?: boolean }): Promise<PipelineResult>
  status(): Promise<Status>
  extraction(document: Document): Promise<Fields | undefined>
  review(document: Document, review: Review): Promise<void>
  evaluate(): Promise<Evaluation[]>
  storage(): Promise<{ available: boolean; mode: 'browser'; persistence?: 'local-sqlite' | 'supabase'; cloudConfigured?: boolean }>
}


export const transformationTargets = ['invoice', 'receipt', 'contract', 'statement', 'report'] as const
export type Target = typeof transformationTargets[number]
export type ValueOrigin = 'extracted' | 'manual' | 'calculated' | 'missing'
export type DraftValue = { value: string | null; origin: ValueOrigin; evidence?: { page: number; quote: string } | null }
export type FieldDefinition = {
  key: string
  label: string
  type: 'text' | 'long' | 'date' | 'decimal' | 'payment'
  required: boolean
  locked: boolean
  calculated: boolean
}
export type DraftField = FieldDefinition & DraftValue
export type DraftTable = { key: string; label: string; columns: FieldDefinition[]; rows: Record<string, DraftValue>[] }
export type TransformationDraft = {
  target: Target
  fields: DraftField[]
  tables: DraftTable[]
  reference_totals: Record<string, DraftValue>
  warnings: string[]
  findings: { field: string; message: string }[]
  incomplete: boolean
}
export type TransformationFormat = 'pdf' | 'docx' | 'jpeg' | 'png' | 'csv' | 'json' | 'txt'


export type DraftStatus = 'draft' | 'incomplete' | 'ready' | 'exported'
export type HistorySort = 'modified' | 'created'

export type DraftSummary = {
  id: string
  source_id: string | null
  source_name: string | null
  name: string
  target: Target
  status: DraftStatus
  incomplete: boolean
  revision: number
  schema_version: number
  created_at: string
  modified_at: string
  exported_at: string | null
}
export type SavedDraft = DraftSummary & { draft: TransformationDraft; original: TransformationDraft | null }
export type DraftPage = { items: DraftSummary[]; next_offset: number | null }

export const draftStatusLabels: Record<DraftStatus, string> = {
  draft:'Draft', incomplete:'Incomplete', ready:'Ready for export', exported:'Exported',
}
