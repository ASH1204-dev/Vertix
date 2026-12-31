import { expect, test } from 'vitest'
import { blank, defaults, plain, type Slide } from '../src/features/presentations/model'
import {
  alignOutline,
  headedNotes,
  instruction,
  refine,
  validSeries,
} from '../src/features/presentations/story'

const notes = 'Revenue by region\nWest 850 USD\nEast 510 USD\n\nGrowth\nServices rose 12%. Hardware rose 2%.'
const [region, growth] = headedNotes(notes, 2)!

test('headings must match the count, have bodies and be distinct', () => {
  expect(headedNotes(notes, 3)).toBeUndefined()
  expect(headedNotes('First paragraph.\n\nNext paragraph.', 2)).toBeUndefined()
  expect(headedNotes(notes.replace('Growth', 'Revenue by region'), 2)).toBeUndefined()
  expect(headedNotes(notes.replaceAll('\n', '\r\n'), 2)?.map((s) => s.heading)).toEqual([
    'Revenue by region',
    'Growth',
  ])
  const steps = alignOutline(defaults, [blank(), blank()], [region, growth])
  expect(steps.map((s) => s.layout)).toEqual(['Chart', 'Summary'])
  expect(steps.map((s) => s.refs)).toEqual([[0], [1]])
  for (const step of steps) expect(instruction(step, defaults).length).toBeLessThanOrEqual(160)
})
test('a chart uses the original values and a common unit', () => {
  const slide = refine({ ...blank(), layout: 'Chart' }, [region], defaults, [])
  expect(slide.rows).toEqual([
    ['West', '850', ' USD'],
    ['East', '510', ' USD'],
  ])
  expect(slide.explanation).toContain('850 USD')
  const rows: Slide['rows'] = [
    ['West', '850', ' USD'],
    ['East', '510', '%'],
  ]
  expect(validSeries(rows)).toBe(false)
  expect(
    validSeries([
      ['West', '2019', ''],
      ['East', '2020', ''],
    ]),
  ).toBe(false)
  expect(
    validSeries([
      ['West', '0', ''],
      ['West', '2', ''],
    ]),
  ).toBe(false)
  const missing = refine({ ...blank(), layout: 'Chart', rows }, [growth], defaults, [])
  expect(missing.rows).toEqual([])
  expect(missing.warning).toContain('source')
})
test('repair a wrong rate even when it occurs elsewhere in the same source', () => {
  const revised = refine(
    { ...blank(), heading: 'Growth', explanation: 'Hardware revenue rose 12%.' },
    [growth],
    defaults,
    [],
  )
  expect(revised.explanation).toEqual('Services rose 12%.')
  expect(revised.evidence[0].quote).toBe(revised.explanation)
})
test('avoid repeated explanations and leave topic-only writing intact', () => {
  const revised = refine(
    { ...blank(), heading: 'Growth', explanation: 'Services rose 12%.' },
    [growth],
    defaults,
    ['Services rose 12%.'],
  )
  expect(revised.explanation).toEqual('Hardware rose 2%.')
  const original = blank()
  expect(refine({ ...original }, [], defaults, [])).toEqual(original)
})
test('the gap in a study prompt stays visible after Markdown cleanup', () => {
  const section = {
    ...growth,
    text: 'Growth\nPlants need a source of energy. Leaves absorb light. Seedlings lean toward windows.',
  }
  const guide = refine({ ...blank(), heading: 'Growth' }, [section], { ...defaults, output: 'guide' }, [])
  expect(plain(guide.question!)).toContain('[…]')
  expect(guide.answer).toBe('Leaves absorb light.')
  expect(guide.notes).toBe('Seedlings lean toward windows.')
  const glossary = {
    ...section,
    text: 'Growth\nPlants need a source of energy. Leaves absorb light. Water loss from leaves is called transpiration. Seedlings lean toward windows.',
  }
  const terms = refine({ ...blank(), heading: 'Growth' }, [glossary], { ...defaults, output: 'guide' }, [])
  expect(terms.parts).toContain('Transpiration')
})
