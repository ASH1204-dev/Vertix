import { notify } from '../hooks/notices'

type Field = { label: string; value: string }
export type OrganizedText = { fields: Field[]; notes: string[] }

export function organizeText(value: string): OrganizedText {
  const result: OrganizedText = { fields: [], notes: [] }
  let notes: string[] = []
  function retainNotes() {
    if (notes.length) result.notes.push(notes.join('\n'))
    notes = []
  }
  for (const rawLine of value.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) { retainNotes(); continue }
    const match = /^([^:=]{1,48})\s*:\s+(.+)$/.exec(line)
    if (match && match[1].trim()) {
      retainNotes()
      result.fields.push({ label: match[1].trim(), value: match[2].trim() })
    } else {
      notes.push(line)
    }
  }
  retainNotes()
  return result
}

export function downloadFile(filename: string, data: Blob) {
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  try { link.click(); notify('Download started.') }
  finally { window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
}

export function downloadJson(filename: string, data: unknown) {
  downloadFile(filename, new Blob([JSON.stringify(data, null, 2)], { type:'application/json' }))
}
