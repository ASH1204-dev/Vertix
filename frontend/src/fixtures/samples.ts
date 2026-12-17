import type { Document, Evaluation, FieldName } from '../services/contracts'

export const fieldLabels: Record<FieldName, string> = {
  invoiceId: 'Invoice ID',
  vendor: 'Vendor',
  subtotal: 'Subtotal',
  tax: 'Tax',
  total: 'Total',
}

export const sampleDocuments: Document[] = [
  {
    id: 'sample-1042', name: 'invoice-1042.pdf', kind: 'sample', status: 'Ready', added: '2026-12-12T09:00:00Z',
    original: { invoiceId: 'INV-1042', vendor: 'Northline Materials', subtotal: '1240.00', tax: '99.20', total: '1339.20' },
    fields: { invoiceId: 'INV-1042', vendor: 'Northline Materials', subtotal: '1240.00', tax: '99.20', total: '1339.20' }, reviews: [],
  },
  {
    id: 'sample-1088', name: 'invoice-1088.pdf', kind: 'sample', status: 'Pending review', added: '2026-12-11T09:00:00Z',
    original: { invoiceId: 'INV-1088', vendor: 'Arc Supply Co.', subtotal: '460.00', tax: '36.80', total: '496.80' },
    fields: { invoiceId: 'INV-1088', vendor: 'Arc Supply Co.', subtotal: '460.00', tax: '', total: '498.60' }, reviews: [],
  },
  {
    id: 'sample-1096', name: 'invoice-1096.pdf', kind: 'sample', status: 'Ready', added: '2026-12-10T09:00:00Z',
    original: { invoiceId: 'INV-1096', vendor: 'Meridian Paper', subtotal: '285.00', tax: '22.80', total: '307.80' },
    fields: { invoiceId: 'INV-1096', vendor: 'Meridian Paper', subtotal: '285.00', tax: '22.80', total: '307.80' }, reviews: [],
  },
]

export const syntheticEvaluation: Evaluation[] = [
  { field: 'Invoice ID', accuracy: 98, precision: 98, recall: 97 },
  { field: 'Vendor', accuracy: 91, precision: 94, recall: 90 },
  { field: 'Subtotal', accuracy: 94, precision: 96, recall: 93 },
  { field: 'Tax', accuracy: 84, precision: 89, recall: 82 },
  { field: 'Total', accuracy: 95, precision: 95, recall: 94 },
]
