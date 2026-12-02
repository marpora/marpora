import { describe, expect, test } from 'vitest'
import { recordFileName, sessionDetail } from '../src/lib/history'

const record = {
  version: 2, code: 'ABC234', title: 'week1', startedAt: '2026-12-01T14:30:05.000Z', endedAt: '2026-12-01T15:20:05.000Z', participants: 4,
  polls: [
    { slide: 2, slideId: 's-q1', question: 'Which is O(log n)?', options: [{ key: 'A', text: 'Binary search' }, { key: 'B', text: 'Linear scan' }], answer: ['A'], counts: { A: 3, B: 1, '?': 1 }, votes: [], openedAt: '', closedAt: null,
      unclear: { slides: [{ index: 0, id: null, title: 'Trees' }, { index: 1, id: null, title: 'Search' }], votes: [{ participant: 'p1', slide: 1, at: '' }, { participant: 'p2', slide: 1, at: '' }, { participant: 'p3', slide: null, at: '' }, { participant: 'p4', slide: 9, at: '' }] } },
    { slide: 4, slideId: null, question: 'How was the pace?', options: [{ key: 'A', text: 'Fine' }, { key: 'B', text: 'Fast' }], answer: [], counts: {}, votes: [], openedAt: '', closedAt: null },
  ],
  signals: [
    { kind: 'lost', slide: 2, slideId: 's-q1', participant: 'p1', at: '' },
    { kind: 'fast', slide: 2, slideId: 's-q1', participant: 'p2', at: '' },
    { kind: 'lost', slide: 0, slideId: null, participant: 'p1', at: '' },
    { kind: 'other', slide: 0, slideId: null, participant: 'p1', at: '' },
  ],
  deck: { file: 'week1.md', sha256: 'a'.repeat(64), slides: [{ index: 0, title: 'Trees' }, { index: 2, title: 'Quiz' }] },
}

describe('session history', () => {
  test('summarises polls and feedback by slide', () => {
    const detail = sessionDetail(record)!
    expect(detail).toMatchObject({ title: 'week1', deckFile: 'week1.md', minutes: 50, participants: 4, unclear: 2, lost: 3 })
    expect(detail.polls[0]).toMatchObject({ slide: 2, slideTitle: 'Quiz', votes: 5, dontKnow: 1, dontKnowShare: 0.2, correctShare: 0.6 })
    expect(detail.polls[0].options.map(option => [option.key, option.count, option.share, option.correct])).toEqual([['A', 3, 0.6, true], ['B', 1, 0.2, false]])
    expect(detail.polls[1]).toMatchObject({ votes: 0, correctShare: null })
    // Slide 1 has no deck title; the question's segment names it. A vote outside the segment is ignored.
    expect(detail.feedback).toEqual([{ slide: 0, title: 'Trees', unclear: 0, lost: 1 }, { slide: 1, title: 'Search', unclear: 2, lost: 0 }, { slide: 2, title: 'Quiz', unclear: 0, lost: 2 }])
  })

  test('refuses what is not a version 1 record and names downloads after the deck', () => {
    expect(sessionDetail({ version: 3 })).toBeNull()
    expect(sessionDetail({ ...record, version: 1 })!.lost, 'version 1 "too fast" counts as lost').toBe(3)
    expect(sessionDetail(null)).toBeNull()
    expect(sessionDetail({ ...record, polls: [{ ...record.polls[0], counts: { A: -5, B: 'x' } }] })!.polls[0].votes).toBe(0)
    expect(recordFileName('ABC234-20261201-143005Z', 'week 1.md')).toBe('week 1-20261201-143005Z.json')
    expect(recordFileName('ABC234-20261201-143005Z', null)).toBe('session-20261201-143005Z.json')
  })
})
