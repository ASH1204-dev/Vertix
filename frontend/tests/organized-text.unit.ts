import { expect, it } from 'vitest'
import { organizeText } from '../src/features/organizeText'

it('retains duplicate field names and the notes that surround them', () => {
  expect(organizeText('Intro\n\nItem: One\nItem: Two\nSource: https://example.test\nhttps://example.test')).toEqual({
    fields: [{ label: 'Item', value: 'One' }, { label: 'Item', value: 'Two' }, { label: 'Source', value: 'https://example.test' }],
    notes: ['Intro', 'https://example.test'],
  })
})
it('leaves text without explicit labels readable as distinct paragraphs', () => {
  expect(organizeText('  First\nline.\n \nSecond paragraph.')).toEqual({ fields: [], notes: ['First\nline.', 'Second paragraph.'] })
})
it('keeps inline punctuation as text when it has no following space', () => {
  expect(organizeText('Time is 12:45.\nNo name:')).toEqual({ fields: [], notes: ['Time is 12:45.\nNo name:'] })
})
