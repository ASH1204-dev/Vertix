import type { CloudDocument, Document, DraftPage, DraftSummary, HistorySort, SavedDraft, ExtractionReport, Models, OCRStatus, PipelineEvent, PipelineResult, Target, TransformationDraft, TransformationFormat, WorkspaceService } from './contracts'

type WireDocument = Omit<Document, 'fields' | 'original'> & {
  fields: Document['fields'] | null
  original: Document['original'] | null
}
type Job = {
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  event: PipelineEvent
  error?: string | null
  result?: PipelineResult | null
}

function normalize({ fields, original, reviews, ...document }: WireDocument): Document {
  return { ...document, fields: fields ?? undefined, original: original ?? undefined, reviews: [...reviews].reverse() }
}

function delay(signal: AbortSignal, interval = 700) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const abort = () => { window.clearTimeout(timer); reject(signal.reason) }
    const timer = window.setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, interval)
    signal.addEventListener('abort', abort, { once:true })
  })
}

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export function apiUrl(value: string, online: boolean) {
  try {
    const url = new URL(value)
    const local = ['127.0.0.1','localhost'].includes(url.hostname)
    const validHost = online
      ? url.protocol === 'https:' && !url.port && /^[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(url.hostname)
        && !/\.(localhost|local|internal)$/i.test(url.hostname)
      : url.protocol === 'http:' && local
    if (validHost &&
        !url.username && !url.password && !url.search && !url.hash && url.pathname.replace(/\/+$/, '') === '/api/v1') {
      return url.origin + '/api/v1'
    }
  } catch { /* Missing or invalid configuration. */ }
}

type OnlineOptions = {
  session: () => { token: string; owner: string; signal: AbortSignal } | undefined
  consent: () => boolean
  unauthorized?: (owner:string)=>void
}

export function createHttpService(baseURL: string, online?: OnlineOptions) {
  const base = apiUrl(baseURL, !!online)
  const jobs = new Map<string, string>()
  let jobsBoundary: AbortSignal | undefined
  const path = (id: string) => '/documents/' + encodeURIComponent(id)
  const draftPath = (id: string) => '/drafts/' + encodeURIComponent(id)

  async function response(endpoint: string, init?: RequestInit, timeout = 120_000) {
    init?.signal?.throwIfAborted()
    if (!base) throw new Error(online ? 'The online API requires a configured HTTPS URL ending in /api/v1.' :
      'Vertix requires an HTTP loopback API URL ending in /api/v1.')
    const session = online?.session()
    if (online && !session) throw new ApiRequestError('Start a new guest session or sign in to continue.', 401)
    const headers = session ? new Headers(init?.headers) : init?.headers
    if (session && headers instanceof Headers) headers.set('Authorization', 'Bearer ' + session.token)
    const signals = [init?.signal, session?.signal, AbortSignal.timeout(timeout)].filter((signal): signal is AbortSignal => !!signal)
    let result: Response
    try {
      result = await fetch(base + endpoint, {
        ...init, headers, cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.any(signals),
      })
    } catch {
      init?.signal?.throwIfAborted()
      session?.signal.throwIfAborted()
      throw new Error(online ? 'The online service could not be reached. It may be starting up. Try again shortly.' :
        'The local Vertix API could not be reached. Check that FastAPI is running and retry.')
    }
    session?.signal.throwIfAborted()
    if (!result.ok) {
      if(result.status===401 && session)online?.unauthorized?.(session.owner)
      const body = await result.json().catch(() => null) as { detail?: unknown } | null
      throw new ApiRequestError(typeof body?.detail === 'string' ? body.detail : 'Vertix could not complete the request (HTTP ' + result.status + ').', result.status)
    }
    return result
  }
  async function request<Result>(endpoint: string, init?: RequestInit): Promise<Result> {
    const result = await response(endpoint, init)
    if (result.status === 204) return undefined as Result
    return result.json() as Promise<Result>
  }
  const json = (body: unknown, headers?: Record<string, string>): RequestInit => ({
    method:'POST', headers:{ 'Content-Type':'application/json', ...headers }, body:JSON.stringify(body),
  })
  function auth(token: string) {
    return { Authorization:'Bearer ' + token }
  }

  async function poll(key: string, endpoint: string, signal: AbortSignal, onProgress: (event: PipelineEvent) => void) {
    const identity = online?.session()
    if (online && !identity) throw new ApiRequestError('Start a new guest session or sign in to continue.', 401)
    if (identity) {
      key = identity.owner + '/' + key
      signal = AbortSignal.any([signal, identity.signal])
      if (identity.signal !== jobsBoundary) {
        jobs.clear()
        jobsBoundary = identity.signal
        identity.signal.addEventListener('abort', () => jobs.clear(), { once:true })
      }
    }
    let jobId = jobs.get(key)
    if (!jobId) {
      if (online && !online.consent()) throw new DOMException('Online processing was cancelled.', 'AbortError')
      const consent = online ? { 'X-Vertix-AI-Consent':'non-sensitive-v1' } : undefined
      const queued = await request<{ jobId: string }>(endpoint, { ...json({}, consent), signal })
      jobId = queued.jobId
      jobs.set(key, jobId)
    }
    let previous = ''
    const deadline = Date.now() + 60 * 60_000
    for (;;) {
      signal.throwIfAborted()
      const job = await request<Job>('/jobs/' + encodeURIComponent(jobId), { signal })
      const eventKey = JSON.stringify(job.event)
      if (eventKey !== previous) { previous = eventKey; onProgress(job.event) }
      if (job.status === 'completed' && job.result) {
        jobs.delete(key)
        return job.result
      }
      if (job.status === 'failed' || job.status === 'cancelled') {
        jobs.delete(key)
        throw new Error(job.error || job.event.message)
      }
      if (Date.now() >= deadline) throw new Error('Stopped waiting for the job. Open the document again to check its status.')
      await delay(signal, online ? 1600 : undefined)
    }
  }

  const service = {
    async upload(file:File, signal?:AbortSignal) {
      const form = new FormData()
      form.set('document', file)
      const entry = normalize(await request<WireDocument>('/documents', { method:'POST', body:form, signal }))
      if (entry.mimeType === 'text/plain') return { ...entry, text:await file.text() }
      return { ...entry, file:new File([file], entry.name, { type:entry.mimeType }) }
    },
    async process(document, { signal, onProgress }) {
      return poll(document.id, path(document.id) + '/process', signal, onProgress)
    },
    status: () => request<Awaited<ReturnType<WorkspaceService['status']>>>('/status'),
    extraction: (document) => request<Awaited<ReturnType<WorkspaceService['extraction']>>>(path(document.id) + '/extraction'),
    review: (document, review) => request<void>(path(document.id) + '/reviews', json(review)),
    evaluate: () => request<Awaited<ReturnType<WorkspaceService['evaluate']>>>('/evaluation'),
    storage: () => request<Awaited<ReturnType<WorkspaceService['storage']>>>('/storage'),
  } satisfies WorkspaceService

  return {
    ...service,
    async presentation<T>(step: 'pdf' | 'notes' | 'understand' | 'outline' | 'compose' | 'chapters' | 'resources',
                          input: unknown, signal: AbortSignal, consent: boolean): Promise<T> {
      if (online && !consent) throw new Error('Please confirm the online processing notice.')
      const init = input instanceof File ? { method:'POST', body:input, headers:{'Content-Type':'application/pdf'} } : json(input)
      const headers = new Headers(init.headers)
      if (online) headers.set('X-Vertix-AI-Consent','non-sensitive-v1')
      const result = await response('/presentations/' + step, { ...init, headers, signal }, 185_000)
      return result.json() as Promise<T>
    },
    template: (target: Target, signal: AbortSignal) => request<TransformationDraft>('/transformations/templates/' + target, { signal }),
    async transform(id: string, target: Target, signal: AbortSignal, progress: (event: PipelineEvent) => void) {
      const identity = online?.session()
      const result = await poll(id + '/' + target, path(id) + '/transform/' + target, signal, progress)
      identity?.signal.throwIfAborted()
      if (!result.draftId) throw new Error('The server did not return a saved transformation. Check Document history.')
      return request<SavedDraft>(draftPath(result.draftId), { signal })
    },
    validateDraft: (draft: TransformationDraft, signal: AbortSignal) =>
      request<TransformationDraft>('/transformations/validate', { ...json(draft), signal }),
    async exportDraft(draft: TransformationDraft, format: TransformationFormat, page: number, signal: AbortSignal) {
      const query = format === 'png' || format === 'jpeg' ? '?page=' + page : ''
      return (await response('/transformations/export/' + format + query, { ...json(draft), signal })).blob()
    },
    newDraft: (target: Target, sourceId: string | null, signal: AbortSignal) =>
      request<SavedDraft>('/drafts', { ...json({ target, source_id:sourceId }), signal }),
    getDraft: (id: string, signal?: AbortSignal) => request<SavedDraft>(draftPath(id), { signal }),
    listDrafts: (query: string, target: Target | '', sort: HistorySort, offset: number, signal: AbortSignal) => {
      const search = new URLSearchParams({ query, sort, offset:String(offset) })
      if (target) search.set('target', target)
      return request<DraftPage>('/drafts?' + search, { signal })
    },
    saveDraft: (id: string, draft: TransformationDraft, revision: number, mutationId: string) =>
      request<SavedDraft>(draftPath(id) + '/save', json({ draft, revision, mutation_id:mutationId })),
    renameDraft: (id: string, revision: number, name: string) =>
      request<DraftSummary>(draftPath(id) + '/rename', json({ revision, name })),
    duplicateDraft: (id: string, revision: number) =>
      request<DraftSummary>(draftPath(id) + '/duplicate', json({ revision })),
    deleteDraft: (id: string, revision: number) =>
      request<void>(draftPath(id) + '?revision=' + revision, { method:'DELETE' }),
    async downloadDraft(id: string, revision: number, format: TransformationFormat, page: number, signal: AbortSignal) {
      return (await response(draftPath(id) + '/export/' + format + '?page=' + page, { ...json({ revision }), signal })).blob()
    },
    async paste(text: string) {
      return { ...normalize(await request<WireDocument>('/documents/text', json({ text }))), text }
    },
    async list(signal: AbortSignal) {
      const documents: Document[] = []
      let offset: number | null = 0
      while (offset !== null) {
        const page: { items: WireDocument[]; nextOffset: number | null } = await request('/documents?limit=50&offset=' + offset, { signal })
        documents.push(...page.items.map(normalize))
        offset = page.nextOffset
      }
      return documents
    },
    async document(id: string, signal?: AbortSignal) {
      return normalize(await request<WireDocument>(path(id), { signal }))
    },
    async source(document: Pick<Document, 'id' | 'name' | 'mimeType'>, signal: AbortSignal) {
      const source = await response(path(document.id) + '/source', { signal })
      if (document.mimeType === 'text/plain') return { text:await source.text() }
      return { file:new File([await source.blob()], document.name, { type:document.mimeType }) }
    },
    report: (id: string, signal?: AbortSignal) => request<ExtractionReport | undefined>(path(id) + '/report', { signal }),
    async remove(id: string) {
      await request<void>(path(id), { method:'DELETE' })
      jobs.delete(id)
    },
    export: async (id: string, format: 'json' | 'csv') => (await response(path(id) + '/export.' + format)).blob(),
    models: (signal: AbortSignal) => request<Models>('/models', { signal }),
    ocr: (signal: AbortSignal) => request<OCRStatus>('/ocr/status', { signal }),
    health: (signal: AbortSignal) => request<{ status: 'ok' }>('/health', { signal }),
    playground: (prompt: string, model: string, signal: AbortSignal) =>
      request<{ answer: string; model: string; latencyMs: number }>('/playground', { ...json({ prompt, model }), signal }),
    sync: (id: string, token: string) => request<CloudDocument>(path(id) + '/cloud-sync', json({ consent:true }, auth(token))),
    removeCloud: (id: string, token: string) => request<void>(path(id) + '/cloud-sync', { method:'DELETE', headers:auth(token) }),
  }
}
