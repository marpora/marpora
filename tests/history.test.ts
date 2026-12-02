import { describe, expect, test } from 'vitest'
import { recordFileName, sessionDetail } from '../src/lib/history'

const record = {
  version: 1, code: 'ABC234', title: 'week1', startedAt: '2026-12-01T14:30:05.000Z', endedAt: '2026-12-01T15:20:05.000Z', participants: 4,
  polls: [
    { slide: 2, slideId: 's-q1', question: 'Which is O(log n)?', options: [{ key: 'A', text: 'Binary search' }, { key: 'B', text: 'Linear scan' }], answer: ['A'], counts: { A: 3, B: 1 }, votes: [], openedAt: '', closedAt: null },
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
    expect(detail).toMatchObject({ title: 'week1', deckFile: 'week1.md', minutes: 50, participants: 4, lost: 2, fast: 1 })
    expect(detail.polls[0]).toMatchObject({ slide: 2, slideTitle: 'Quiz', votes: 4, correctShare: 0.75 })
    expect(detail.polls[0].options.map(option => [option.key, option.count, option.share, option.correct])).toEqual([['A', 3, 0.75, true], ['B', 1, 0.25, false]])
    expect(detail.polls[1]).toMatchObject({ votes: 0, correctShare: null })
    expect(detail.feedback).toEqual([{ slide: 0, title: 'Trees', lost: 1, fast: 0 }, { slide: 2, title: 'Quiz', lost: 1, fast: 1 }])
  })

  test('refuses what is not a version 1 record and names downloads after the deck', () => {
    expect(sessionDetail({ version: 2 })).toBeNull()
    expect(sessionDetail(null)).toBeNull()
    expect(sessionDetail({ ...record, polls: [{ ...record.polls[0], counts: { A: -5, B: 'x' } }] })!.polls[0].votes).toBe(0)
    expect(recordFileName('ABC234-20261201-143005Z', 'week 1.md')).toBe('week 1-20261201-143005Z.json')
    expect(recordFileName('ABC234-20261201-143005Z', null)).toBe('session-20261201-143005Z.json')
  })
})
