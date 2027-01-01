import { expect, test } from 'vitest'
import { attend, operands } from '../src/features/presentations/lesson'
import { blank, type Deck } from '../src/features/presentations/model'
import { blockingIssue, brokenFigure, reviewPage, validVideo } from '../src/features/presentations/quality'
import { headedNotes } from '../src/features/presentations/story'

const example='Q = [1,0]\nK1 = [1,0]\nK2 = [0,1]\nK3 = [1,1]\nV1 = [2,0]\nV2 = [0,2]\nV3 = [2,2]'

test('derives normalized attention and values from source vectors without rounding intermediate results',()=>{
  const input=operands(example)!
  const {dots,scores,weights,output}=attend(input)
  expect(dots).toEqual([1,0,1])
  expect(scores[0]).toBeCloseTo(1/Math.sqrt(2),10)
  expect(weights.reduce((a,b)=>a+b)).toBeCloseTo(1,12)
  expect(output[0]).toBeCloseTo(1.604,3)
  expect(output[1]).toBeCloseTo(1.198,3)
  expect(attend(input,[0,0]).output).toEqual([4/3,4/3])
  expect(attend(input,[97,97]).weights.every(Number.isFinite)).toBe(true)
})
test('rejects malformed examples, diagrams and non-YouTube links',()=>{
  expect(operands(example+'\nV3 = [1,2]')).toBeUndefined()
  expect(operands(example.replace('1,0','1,'))).toBeUndefined()
  expect(brokenFigure({kind:'matrix',layout:'Table',data:[[1,2]]})).toBe(true)
  expect(validVideo('https://www.youtube.com/watch?v=abc&next=bad')).toBe(false)
  expect(validVideo('https://www.youtube.com.example.org/watch?v=ABCDEFGHIJK')).toBe(false)
  expect(blockingIssue({...blank(),layout:'Feature'})).toMatch(/image/)
})
test('keeps paragraphs together and flags new quantities and repetitive composition',()=>{
  const sections=headedNotes('## Series\n\nObserved 42 samples.\n\nAll were usable.\n\n## Trend\n\nThe rate fell.',2)!
  expect(sections[0].text).toContain('All were usable')
  const deck:Deck={slides:Array.from({length:4},()=>({...blank(),edited:false,refs:[0],explanation:'There were 42 samples and 12 errors.'})),theme:'Academic Editorial',font:'',accent:''}
  expect(reviewPage(deck,3,sections)).toContain('Four consecutive')
  expect(reviewPage(deck,3,sections)).toContain('12')
  expect(reviewPage(deck,3,sections)).not.toContain('42')
})
