// Stable slide identities.
//
//   <!-- slide-id: s-k3x9q2 -->
//
// A slide's position changes whenever a slide is inserted or removed. Audience
// feedback, ink and AI revisions need to stay attached to the same slide across
// those edits, so each slide may carry an ID in a Marp comment directive. The
// directive renders nothing and never becomes a presenter note. Shared by the
// editor (Vite) and the local CLI (Node), so this file is plain JavaScript.

export const SLIDE_ID_KEY = 'slide-id'
/** `<!-- answer: C -->` marks the correct option(s) of a check question. */
export const ANSWER_KEY = 'answer'
const VALID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

/**
 * @typedef {object} SlideRecord
 * @property {string | null} id First `slide-id` value on the slide, as written.
 * @property {number} insertLine Zero-based source line where a new ID comment belongs.
 * @property {[number, number] | null} comment Source line range of the comment holding `id`.
 * @property {number} extra Additional `slide-id` directives on the same slide (ignored).
 * @property {string | null} answer The slide's `answer` directive, if any.
 */

/** @param {unknown} id */
export function isValidSlideId(id) {
  return typeof id === 'string' && VALID.test(id)
}

/** @param {Iterable<string>} [taken] */
export function newSlideId(taken = []) {
  const used = new Set(taken)
  for (;;) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(6))
    const id = `s-${Array.from(bytes, byte => ALPHABET[byte % ALPHABET.length]).join('')}`
    if (!used.has(id)) return id
  }
}

/**
 * Teach a Marp instance the `slide-id` directive. After `marp.render(source, env)`,
 * `env.marporaSlides` holds one SlideRecord per rendered slide, and each slide's
 * <section> carries `data-slide-id` when its ID is valid.
 * @param {import('@marp-team/marp-core').Marp} marp
 */
export function slideIds(marp) {
  // A registered directive is consumed by Marpit instead of becoming a note.
  // It sets no style; Marpora reads the parsed value from the token stream.
  marp.customDirectives.local[SLIDE_ID_KEY] = () => ({})
  marp.customDirectives.local[ANSWER_KEY] = () => ({})
  marp.markdown.core.ruler.after('marpit_directives_parse', 'marpora_slide_ids', state => {
    if (state.inlineMode) return
    /** @type {SlideRecord[]} */
    const slides = []
    /** @type {any} */
    let open = null
    for (const token of state.tokens) {
      if (token.meta?.marpitSlideElement === 1) {
        open = token
        // Slide boundaries map to the front matter, the `---` separator or a
        // headingDivider heading. The line after it always belongs to this slide.
        slides.push({ id: null, insertLine: token.map?.[1] ?? 0, comment: null, extra: 0, answer: null })
        continue
      }
      const record = slides[slides.length - 1]
      if (!record) continue
      // Without front matter the first slide opens at its first block: put the
      // ID above that block rather than after it.
      if (slides.length === 1 && open && token !== open && record.insertLine === open.map?.[1] && open.map && token.type !== 'front_matter' && token.map?.[0] === open.map[0]) record.insertLine = open.map[0]
      for (const comment of [token, ...(token.children || [])]) {
        const parsed = comment.type === 'marpit_comment' ? comment.meta?.marpitParsedDirectives : undefined
        if (parsed && ANSWER_KEY in parsed && record.answer === null) record.answer = String(parsed[ANSWER_KEY] ?? '')
        if (!parsed || !(SLIDE_ID_KEY in parsed)) continue
        if (record.id !== null) { record.extra += 1; continue }
        record.id = String(parsed[SLIDE_ID_KEY] ?? '')
        record.comment = token.map ? [token.map[0], token.map[1]] : null
        if (isValidSlideId(record.id)) open.attrSet('data-slide-id', record.id)
      }
    }
    state.env.marporaSlides = slides
  })
}

/**
 * Summarize IDs as the CLI and editor report them. A duplicate is every
 * occurrence after the first; the first slide keeps the ID.
 * @param {SlideRecord[]} slides
 */
export function slideIdReport(slides) {
  const seen = new Set()
  const report = { ids: /** @type {(string | null)[]} */ ([]), missing: /** @type {number[]} */ ([]), invalid: /** @type {number[]} */ ([]), duplicate: /** @type {number[]} */ ([]), extra: /** @type {number[]} */ ([]) }
  slides.forEach((slide, index) => {
    const id = slide.id !== null && isValidSlideId(slide.id) && !seen.has(slide.id) ? slide.id : null
    report.ids.push(id)
    if (slide.extra) report.extra.push(index)
    if (slide.id === null) report.missing.push(index)
    else if (!isValidSlideId(slide.id)) report.invalid.push(index)
    else if (seen.has(slide.id)) report.duplicate.push(index)
    else seen.add(slide.id)
  })
  return report
}

/**
 * Give every slide a unique, valid ID without touching existing good ones.
 * Missing IDs are inserted as their own comment line; invalid or duplicated
 * values are replaced inside the existing comment. Line endings are preserved.
 * @param {string} source
 * @param {SlideRecord[]} slides Records from rendering this exact source.
 */
export function assignSlideIds(source, slides) {
  const report = slideIdReport(slides)
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const lines = source.split('\n')
  const taken = new Set(slides.map(slide => slide.id).filter(id => id !== null))
  /** @type {{ slide: number, id: string, action: 'added' | 'replaced', previous?: string }[]} */
  const changes = []
  /** @type {{ line: number, text: string }[]} */
  const inserts = []
  const ids = [...report.ids]
  for (const index of [...report.invalid, ...report.duplicate, ...report.missing].sort((a, b) => a - b)) {
    const slide = slides[index]
    const id = newSlideId(taken)
    taken.add(id)
    ids[index] = id
    if (slide.id !== null && slide.comment) {
      const previous = slide.id
      const [start, end] = slide.comment
      const pattern = new RegExp(`(${SLIDE_ID_KEY}\\s*:\\s*)(["']?)${previous.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\2`)
      const line = lines.findIndex((text, number) => number >= start && number < end && pattern.test(text))
      if (line >= 0) {
        lines[line] = lines[line].replace(pattern, `$1${id}`)
        changes.push({ slide: index, id, action: 'replaced', previous })
        continue
      }
    }
    inserts.push({ line: slide.insertLine, text: `<!-- ${SLIDE_ID_KEY}: ${id} -->${eol === '\r\n' ? '\r' : ''}` })
    changes.push({ slide: index, id, action: 'added' })
  }
  // Insert from the bottom so earlier line numbers stay valid.
  for (const { line, text } of inserts.sort((a, b) => b.line - a.line)) {
    if (line >= lines.length) {
      // The slide ends the file: keep a final newline if the file had one.
      const last = lines.length - 1
      if (lines[last] === '') lines.splice(last, 0, text)
      else { if (eol === '\r\n') lines[last] += '\r'; lines.push(text.replace(/\r$/, '')) }
    } else lines.splice(line, 0, text)
  }
  return { text: lines.join('\n'), ids, changes }
}
