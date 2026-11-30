import { expect, test } from 'vitest'
import { changeInk, hitsStroke, isInkChange, mergeInk, type InkStroke } from '../src/lib/ink'
import { isAction } from '../src/lib/presentation'

const stroke: InkStroke = { id: '11111111-1111-4111-8111-111111111111', tool: 'pen', color: '#ef4444', width: 4, points: [[0.2, 0.3], [0.8, 0.3]] }
test('eraser intersects line segments between sparse samples and accounts for slide aspect ratio', () => {
  expect(hitsStroke(stroke, [0.5, 0.3], 16 / 9)).toBe(true)
  expect(hitsStroke(stroke, [0.5, 0.8], 16 / 9)).toBe(false)
  expect(hitsStroke({ ...stroke, points: [[0.5, 0.5]] }, [0.5, 0.51], 4 / 3)).toBe(true)
})
test('drawing updates one stroke, deletion leaves other strokes intact and stale pages cannot erase newer ink', () => {
  const first = changeInk(undefined, { kind: 'stroke', stroke })
  const extended = changeInk(first, { kind: 'stroke', stroke: { ...stroke, points: [...stroke.points, [0.9, 0.4]] } })
  expect(extended.strokes).toHaveLength(1)
  expect(first.strokes[0].points).toHaveLength(2)
  const second = { ...stroke, id: '22222222-2222-4222-8222-222222222222' }
  const page = changeInk(extended, { kind: 'stroke', stroke: second })
  expect(changeInk(page, { kind: 'remove', id: stroke.id }).strokes).toEqual([second])
  expect(changeInk(page, { kind: 'clear' }).strokes).toEqual([])
  expect(mergeInk({ 0: extended }, { 0: first, 1: page })).toEqual({ 0: extended, 1: page })
})
test('untrusted ink commands reject invalid coordinates, unbounded payloads and arbitrary SVG colors', () => {
  expect(isAction({ kind: 'ink', slide: 0, change: { kind: 'stroke', stroke } })).toBe(true)
  for (const invalid of [{ ...stroke, points: [[NaN, 0]] }, { ...stroke, points: [[-1, 0]] }, { ...stroke, points: Array(4097).fill([0, 0]) }, { ...stroke, color: 'url(https://example.com)' }, { ...stroke, width: 999 }]) expect(isInkChange({ kind: 'stroke', stroke: invalid })).toBe(false)
  expect(isAction({ kind: 'ink', slide: -1, change: { kind: 'clear' } })).toBe(false)
})
