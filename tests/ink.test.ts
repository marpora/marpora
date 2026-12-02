import { expect, test } from 'vitest'
import { appendInk, changeInk, hasInk, hitsStroke, isInkChange, mergeInk, type InkStroke } from '../src/lib/ink'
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

test('saved ink is drawn into the exported slide SVG at the slide size and only when strokes remain', () => {
  expect(hasInk({})).toBe(false)
  expect(hasInk({ 0: { revision: 2, strokes: [] } })).toBe(false)
  expect(hasInk({ 1: { revision: 1, strokes: [stroke] } })).toBe(true)
  const doc = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"></svg>', 'image/svg+xml')
  appendInk(doc.documentElement, [], 1280, 720)
  expect(doc.querySelector('[data-marpora-ink]')).toBeNull()
  appendInk(doc.documentElement, [stroke, { ...stroke, id: '22222222-2222-4222-8222-222222222222', tool: 'highlighter', width: 24 }], 1280, 720)
  const paths = doc.querySelectorAll('[data-marpora-ink] path')
  expect(paths).toHaveLength(2)
  expect(paths[0].getAttribute('d')).toBe('M256,216 L1024,216')
  expect(paths[0].getAttribute('stroke-width')).toBe('5.12')
  expect(paths[0].namespaceURI).toBe('http://www.w3.org/2000/svg')
  expect(paths[1].getAttribute('opacity')).toBe('0.35')
})
