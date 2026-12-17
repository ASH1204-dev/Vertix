import { describe, expect, it } from 'vitest'
import { validateFile, validateInvoice } from '../src/services/validation'

const valid = { invoiceId: 'INV-1', vendor: 'Sample', subtotal: '0.10', tax: '0.20', total: '0.30' }
describe('invoice arithmetic', () => {
  it('uses cents for decimal addition', () => expect(validateInvoice(valid)).toEqual([]))
  it('identifies both missing and invalid fields', () => {
    expect(validateInvoice({ ...valid, invoiceId: ' ', tax: '0.123' }).map(({ field }) => field)).toEqual(['invoiceId', 'tax'])
  })
  it('identifies the expected total', () => {
    expect(validateInvoice({ ...valid, total: '0.31' })).toEqual([{ field: 'total', message: 'Subtotal plus tax should equal $0.30.' }])
  })
})
describe('local file validation', () => {
  it('checks the content signature', async () => {
    await expect(validateFile(new File(['pretend image'], 'test.png'))).rejects.toThrow('Choose a valid')
    await expect(validateFile(new File(['%PDF-1.7'], 'test.pdf'))).resolves.toBeUndefined()
  })
  it('rejects an empty file', async () => {
    await expect(validateFile(new File([], 'test.pdf'))).rejects.toThrow('empty')
  })
})
