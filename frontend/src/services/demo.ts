import { syntheticEvaluation } from '../fixtures/samples'
import { processingStages } from './contracts'
import type { WorkspaceService } from './contracts'
import { validateFile } from './validation'

const messages = [
  'Opened synthetic source document.',
  'Mapped sample document text regions.',
  'Loaded fixture text for the OCR stage.',
  'Read structured fields from the example fixture.',
  'Prepared fields for arithmetic validation.',
  'Prepared result in browser memory.',
]

function wait(ms: number, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}

export const demoService: WorkspaceService = {
  async upload(file) {
    await validateFile(file)
    return { id: crypto.randomUUID(), name: file.name, added: new Date().toISOString(), status: 'Local file', kind: 'local', file, reviews: [] }
  },
  async process(document, { signal, onProgress, simulateFailure }) {
    if (document.kind !== 'sample' || !document.fields) throw new Error('Simulation is available for synthetic documents only.')
    const fields = { ...document.fields }
    for (const [index, stage] of processingStages.entries()) {
      onProgress({ stage, progress: Math.round(index / processingStages.length * 100), message: 'Running ' + stage.toLowerCase() + ' simulation…' })
      await wait(650, signal)
      if (simulateFailure && stage === 'OCR') throw new Error('Simulated OCR failure. Retry with the failure option disabled.')
      onProgress({ stage, progress: Math.round((index + 1) / processingStages.length * 100), message: messages[index] })
    }
    return { documentId: document.id, fields, mode: 'demo' }
  },
  async status() { return { mode: 'demo', api: false, model: false, auth: false, cloud: false } },
  async extraction(document) { return document.fields ? { ...document.fields } : undefined },
  async review() { /* Review history is held by the workspace session. */ },
  async evaluate() { return syntheticEvaluation.map((field) => ({ ...field })) },
  async storage() { return { available: true, mode: 'browser' } },
}
