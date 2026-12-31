import type { ExtractionReport, Fields, ValidationIssue } from './contracts'
import { fieldLabels } from '../fixtures/samples'

function toCents(value: string) {
  const normalized = value.trim()
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(normalized)) return null
  const [dollars, cents = ''] = normalized.split('.')
  return Number(dollars) * 100 + Number(cents.padEnd(2, '0'))
}

export function validateInvoice(fields: Fields): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  for (const field of ['invoiceId', 'vendor', 'subtotal', 'tax', 'total'] as const) {
    const value = fields[field]
    if (!value.trim()) issues.push({ field, message: fieldLabels[field] + ' is missing.' })
    else if (field !== 'invoiceId' && field !== 'vendor' && toCents(value) === null) {
      issues.push({ field, message: fieldLabels[field] + ' must be a nonnegative amount with up to two decimal places.' })
    }
  }

  const subtotal = toCents(fields.subtotal)
  const tax = toCents(fields.tax)
  const total = toCents(fields.total)
  if (subtotal !== null && tax !== null && total !== null && subtotal + tax !== total) {
    issues.push({ field: 'total', message: 'Subtotal plus tax should equal $' + ((subtotal + tax) / 100).toFixed(2) + '.' })
  }
  return issues
}

export const supportedFiles = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp'
export async function validateFile(file: File) {
  if (file.size === 0) throw new Error('This file is empty.')
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose a file of 25 MB or less.')
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const ascii = (offset: number, end: number) => String.fromCharCode(...bytes.slice(offset, end))
  const pdf = /\.pdf$/i.test(file.name) && ascii(0, 5) === '%PDF-'
  const png = /\.png$/i.test(file.name) && bytes[0] === 137 && ascii(1, 4) === 'PNG'
  const jpeg = /\.jpe?g$/i.test(file.name) && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  const gif = /\.gif$/i.test(file.name) && /^GIF8[79]a$/.test(ascii(0, 6))
  const webp = /\.webp$/i.test(file.name) && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
  const bmp = /\.bmp$/i.test(file.name) && ascii(0, 2) === 'BM'
  if (!(pdf || png || jpeg || gif || webp || bmp)) throw new Error('Choose a valid PDF, PNG, JPEG, WebP, GIF or BMP file.')
}


export function validateReviewedAmounts(fields: Fields, report: Pick<ExtractionReport, 'kind' | 'data'>): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  if (!fields.vendor.trim()) issues.push({ field:'vendor', message:'Vendor is missing.' })
  if (report.kind === 'invoice' && !fields.invoiceId.trim()) issues.push({ field:'invoiceId', message:'Invoice ID is missing.' })
  if (!fields.total.trim()) issues.push({ field:'total', message:'Total is missing.' })
  // OCR can merge adjacent columns into one field. Keep the literal value
  // visible until the reviewer separates it from the next labelled column.
  for (const field of ['invoiceId', 'vendor'] as const) {
    if (/\S\s+(?:(?:invoice |due )?date|currency|subtotal|total)\s*:\s*\S/i.test(fields[field])) {
      issues.push({ field, message:'This value includes another field. Check the original before accepting.' })
    }
  }
  const currency = report.data.currency
  const precision = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)
    ? new Intl.NumberFormat('en', { style:'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
    : 2

  function amount(raw: string): bigint | null {
    const match = /^(-?)(\d{1,16})(?:\.(\d+))?$/.exec(raw.trim())
    if (!match || (match[3]?.length ?? 0) > precision) return null
    const scaled = BigInt(match[2] + (match[3] ?? '').padEnd(precision, '0'))
    return match[1] ? -scaled : scaled
  }
  const subtotal = amount(fields.subtotal)
  const tax = amount(fields.tax)
  const total = amount(fields.total)
  const discount = typeof report.data.discount === 'string' ? amount(report.data.discount) : 0n
  for (const [field, value] of [['subtotal', subtotal], ['tax', tax], ['total',total]] as const) {
    if (fields[field].trim() && value === null) issues.push({
      field, message:'Enter a decimal amount with at most ' + precision + ' fractional digits.',
    })
  }
  if (subtotal !== null && total !== null && (!fields.tax.trim() || tax !== null) && discount !== null &&
    subtotal + (tax ?? 0n) - (discount < 0n ? -discount : discount) !== total) {
    issues.push({ field:'total', message:'Subtotal plus tax minus the source discount should equal the total.' })
  }
  return issues
}
