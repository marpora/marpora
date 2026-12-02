import { describe, expect, test } from 'vitest'
import { renderPreview } from '../src/lib/render'
import { quizzesFromHtml, resultsOverlay, segmentBefore, sessionFile, slideIdUpgrade, type LivePoll, type LiveRecord, type Quiz } from '../src/lib/live'
import { qrPath } from '../src/lib/qr'

const deck = `---
marp: true
theme: marpora-lecture
---
<!-- slide-id: s-intro -->
# Trees

- Not a question
- Just bullets

---
<!-- slide-id: s-quiz -->
<!-- _class: clicker -->
<!-- answer: C -->

## Which traversal visits leaves before their parents?

- **A.** Pre-order
- **B.** In-order
- **C.** Post-order

---

## Order matters

1) Out of order
2) Not lettered

* A) First
* B) Second, revealed by click
`

describe('check questions', () => {
  test('come from lettered options, the slide heading and the answer directive', async () => {
    const rendered = await renderPreview(deck, { mode: 'slides' })
    expect(rendered.notes[1]).toEqual([])
    const quizzes = quizzesFromHtml(rendered.html, rendered.answers)
    expect(quizzes[0]).toBeNull()
    expect(quizzes[1]).toEqual({
      question: 'Which traversal visits leaves before their parents?',
      options: [{ key: 'A', text: 'Pre-order' }, { key: 'B', text: 'In-order' }, { key: 'C', text: 'Post-order' }],
      answer: ['C'],
    })
    expect(quizzes[2]).toEqual({ question: 'Order matters', options: [{ key: 'A', text: 'First' }, { key: 'B', text: 'Second, revealed by click' }], answer: [] })
  })

  test('ignore lists whose letters skip or start elsewhere', () => {
    const html = '<div><svg data-marpit-svg><foreignObject><section><h2>Q</h2><ul><li>A. one</li><li>C. three</li></ul><ol><li>B. two</li><li>C. three</li></ol></section></foreignObject></svg></div>'
    expect(quizzesFromHtml(html)).toEqual([null])
  })
})

describe('slide IDs before a live session', () => {
  test('are added where missing, keep existing ones and are not offered again', async () => {
    const source = '---\nmarp: true\n---\n# One\n\n---\n<!-- slide-id: s-keep -->\n## Two\n\n---\n\n## Three\n'
    const first = await renderPreview(source, { mode: 'slides' })
    const upgrade = slideIdUpgrade(source, first.slideRecords)!
    expect(upgrade.count).toBe(2)
    expect(upgrade.ids[1]).toBe('s-keep')
    expect(new Set(upgrade.ids).size).toBe(3)
    const second = await renderPreview(upgrade.text, { mode: 'slides' })
    expect(second.slideIds).toEqual(upgrade.ids)
    expect(second.titles).toEqual(first.titles)
    expect(second.notes).toEqual(first.notes)
    expect(slideIdUpgrade(upgrade.text, second.slideRecords)).toBeNull()
  })
})

describe('session records', () => {
  test('carry deck context and a filesystem-safe timestamp', () => {
    const record: LiveRecord = { version: 1, code: 'ABC234', title: 'Trees', startedAt: '2026-12-01T14:30:05.123Z', endedAt: '2026-12-01T15:20:00.000Z', participants: 2, polls: [], signals: [] }
    const file = sessionFile(record, { path: '/course/week 3/trees.md', slideIds: ['s-intro', null], titles: ['Trees', 'Quiz'], sha256: 'abc' })
    expect(file.stamp).toBe('20261201-143005Z')
    expect(file.name).toBe('trees-20261201-143005Z.json')
    const content = JSON.parse(file.content)
    expect(content.deck).toEqual({ file: 'trees.md', sha256: 'abc', slides: [{ index: 0, id: 's-intro', title: 'Trees' }, { index: 1, id: null, title: 'Quiz' }] })
    expect(content.code).toBe('ABC234')
  })

  test('project results without the answer until it is revealed', () => {
    const poll: LivePoll = { id: 1, slide: 1, slideId: 's-quiz', question: 'Q', options: [{ key: 'A', text: 'x' }, { key: 'B', text: 'y' }], answer: ['B'], open: false, revealed: false, counts: { B: 3, '?': 2 }, responses: 5 }
    expect(resultsOverlay(poll)).toEqual({ kind: 'results', question: 'Q', options: [{ key: 'A', text: 'x', count: 0 }, { key: 'B', text: 'y', count: 3 }], answer: [], total: 5, dontKnow: 2 })
    expect(resultsOverlay({ ...poll, revealed: true })).toMatchObject({ answer: ['B'] })
  })

  test('draw join links as QR paths', () => {
    const { size, path } = qrPath('https://live.marpora.com/j/ABC234')
    expect(size).toBeGreaterThanOrEqual(21)
    expect(path).toMatch(/^M\d+ \d+h1v1h-1z/)
  })

  test('asks about the slides taught since the previous question', () => {
    const quiz: Quiz = { question: 'Q', options: [], answer: [] }
    const quizzes = [null, null, quiz, null, null, null, quiz, quiz]
    const titles = ['Intro', 'Trees', 'Quiz 1', 'Walks', 'Recursion', 'Base case', 'Quiz 2', 'Quiz 3']
    const ids = ['s-0', 's-1', 's-2', 's-3', null, 's-5', 's-6', 's-7']
    expect(segmentBefore(2, quizzes, titles, ids).map(slide => slide.title)).toEqual(['Intro', 'Trees'])
    expect(segmentBefore(6, quizzes, titles, ids)).toEqual([{ index: 3, id: 's-3', title: 'Walks' }, { index: 4, id: null, title: 'Recursion' }, { index: 5, id: 's-5', title: 'Base case' }])
    expect(segmentBefore(7, quizzes, titles, ids), 'two questions in a row teach nothing new').toEqual([])
    expect(segmentBefore(6, quizzes, titles, ids, 2).map(slide => slide.index)).toEqual([4, 5])
  })
})
