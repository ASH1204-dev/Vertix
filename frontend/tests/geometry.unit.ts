import { expect, it } from 'vitest'
import { counterweight, paperEdge, waveStrength } from '../src/features/geometry'

it('moves the counterweight along its designed arc on both layouts', () => {
  for (const angle of [-5, -2.4, 0, 2.4, 7.5]) {
    for (const compact of [true,false]) {
      const [x,y] = counterweight(angle, compact)
      if (compact) expect(Math.hypot(x - 208, y - 104)).toBeCloseTo(100)
      else expect(Math.hypot((x - 640) / 639, (y - 261) / 254)).toBeCloseTo(1, 8)
    }
  }
})

it('clamps wave displacement and preserves the tangent at every join', () => {
  expect(paperEdge(0)).toBe('M0 14 C85 14 94 62 720 60 C1346 58 1320 14 1440 20 V113 H0 Z')
  for (const value of [-5,-1,-.5,0,.25,.8,1,3]) {
    const points = paperEdge(value).split(' ').map(Number)
    expect(points[7] - points[5]).toBeCloseTo(points[9] - points[7])
    expect(Math.abs(points[7] - 60)).toBeLessThanOrEqual(15)
  }
})

it('preserves direction and strength across refresh rates and ignores tiny movements', () => {
  expect(waveStrength(22)).toBe(0)
  for (const hz of [60,120]) {
    const speeds = [300,900,1800,3600]
    const strengths = speeds.map(v => waveStrength((v / hz) * 1000 / (1000 / hz)))
    expect(strengths[0]).toBeLessThan(strengths[1])
    expect(strengths[1]).toBeLessThan(strengths[2])
    expect(strengths[2]).toBeCloseTo(1, 10)
    expect(strengths[3]).toBe(1)
    speeds.forEach((speed,i) => expect(waveStrength(-speed)).toBeCloseTo(-strengths[i]))
  }
})
