import { describe, expect, test } from 'vitest'
import { Marp } from '@marp-team/marp-core'
import { assignSlideIds, isValidSlideId, newSlideId, slideIdReport, slideIds, type SlideRecord } from '../src/lib/slide-ids.mjs'
import { renderPreview } from '../src/lib/render'

function records(source: string): SlideRecord[] {
  const marp = new Marp({ html: true, script: false })
  slideIds(marp)
  const env: { marporaSlides?: SlideRecord[] } = {}
  marp.render(source, env)
  return env.marporaSlides || []
}

function assign(source: string) {
  const result = assignSlideIds(source, records(source))
  return { ...result, after: slideIdReport(records(result.text)) }
}

describe('slide IDs', () => {
  test('generates valid, unused IDs', () => {
    const id = newSlideId(['s-aaaaaa'])
    expect(id).toMatch(/^s-[0-9a-z]{6}$/)
    expect(isValidSlideId(id)).toBe(true)
    expect(isValidSlideId('bad id')).toBe(false)
    expect(isValidSlideId('-leading')).toBe(false)
  })

  test('are rendered as data attributes, never as presenter notes', async () => {
    const source = '---\nmarp: true\n---\n<!-- slide-id: s-intro -->\n# One\n<!-- real note -->\n\n---\n\n# Two'
    const rendered = await renderPreview(source, { mode: 'slides' })
    expect(rendered.notes).toEqual([['real note'], []])
    expect(rendered.slideIds).toEqual(['s-intro', null])
    expect(rendered.html).toContain('data-slide-id="s-intro"')
    expect(rendered.html).not.toContain('slide-id:')
  })

  test('follow the slides that survive hidden-slide removal', async () => {
    const source = '---\nmarp: true\n---\n<!-- slide-id: a -->\n# A\n\n---\n<!-- slide-id: b -->\n<!-- hide -->\n# B\n\n---\n<!-- slide-id: c -->\n# C'
    expect((await renderPreview(source, { mode: 'slides' })).slideIds).toEqual(['a', 'c'])
  })

  test('report missing, invalid, duplicate and extra IDs; the first duplicate keeps its ID', () => {
    const source = '---\nmarp: true\n---\n<!-- slide-id: a -->\n<!-- slide-id: z -->\n# A\n\n---\n<!-- slide-id: a -->\n# B\n\n---\n<!-- slide-id: "no spaces" -->\n# C\n\n---\n# D'
    expect(slideIdReport(records(source))).toEqual({ ids: ['a', null, null, null], missing: [3], invalid: [2], duplicate: [1], extra: [0] })
  })

  test('assign only what is needed and keep existing IDs and the rest of the text', () => {
    const source = '---\nmarp: true\n---\n\n<!-- slide-id: keep-me -->\n# A\n\n---\n<!-- slide-id: keep-me -->\n# B\n\n---\n\n# C\n'
    const { text, changes, after } = assign(source)
    expect(after.ids[0]).toBe('keep-me')
    expect(after.ids.every(id => id !== null)).toBe(true)
    expect(new Set(after.ids).size).toBe(3)
    expect(changes.map(change => change.action)).toEqual(['replaced', 'added'])
    expect(text.replace(/<!-- slide-id: [^>]+ -->\n/g, '').replace(/slide-id: s-\w+/, 'slide-id: keep-me')).toBe(source.replace(/<!-- slide-id: keep-me -->\n/g, ''))
    expect(assign(text).changes).toEqual([])
  })

  test('place IDs inside the right slide for headingDivider, no front matter, CRLF and empty slides', () => {
    const divided = '---\nmarp: true\nheadingDivider: 2\n---\n# A\ntext\n\n## B\nmore\n'
    expect(assign(divided).after.ids.every(Boolean)).toBe(true)
    expect(assign(divided).text).toMatch(/## B\n<!-- slide-id: s-\w+ -->\nmore/)

    const bare = 'First\nparagraph\n\n---\n# Two'
    expect(assign(bare).text).toMatch(/^<!-- slide-id: s-\w+ -->\nFirst\nparagraph/)

    const crlf = '---\r\nmarp: true\r\n---\r\n# A\r\n\r\n---\r\n---'
    const result = assign(crlf)
    expect(result.after.ids).toHaveLength(3)
    expect(result.after.ids.every(Boolean)).toBe(true)
    expect(result.text.replace(/\r\n/g, '')).not.toContain('\n')
  })
})
