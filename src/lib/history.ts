// Session history: what a stored live record says, in the shape the history
// panel shows. Records come from the cloud, so every field is checked.
import type { LiveRecord } from './live'

export interface PollResult {
  slide: number
  slideTitle: string | null
  question: string
  options: { key: string; text: string; count: number; share: number; correct: boolean }[]
  votes: number
  /** Share of votes on a correct option, or null for a poll without an answer. */
  correctShare: number | null
}
export interface SlideFeedback { slide: number; title: string | null; lost: number; fast: number }
export interface SessionDetail {
  title: string
  deckFile: string | null
  startedAt: string
  minutes: number
  participants: number
  polls: PollResult[]
  feedback: SlideFeedback[]
  lost: number
  fast: number
}

type Stored = LiveRecord & { deck?: { file?: string | null; slides?: { index: number; title?: string }[] } }

const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0

/** The history view of one record, or null if it is not a version 1 record. */
export function sessionDetail(value: unknown): SessionDetail | null {
  const record = value as Stored
  if (!record || typeof record !== 'object' || record.version !== 1 || !Array.isArray(record.polls) || !Array.isArray(record.signals)) return null
  const titles = new Map<number, string>()
  for (const slide of Array.isArray(record.deck?.slides) ? record.deck.slides : []) if (Number.isInteger(slide?.index) && typeof slide.title === 'string' && slide.title) titles.set(slide.index, slide.title)
  const titleOf = (slide: number) => titles.get(slide) ?? null

  const polls = record.polls.filter(poll => poll && Array.isArray(poll.options)).map(poll => {
    const counts = poll.counts && typeof poll.counts === 'object' ? poll.counts : {}
    const answer = new Set(Array.isArray(poll.answer) ? poll.answer : [])
    const votes = poll.options.reduce((sum, option) => sum + count(counts[option.key]), 0)
    const options = poll.options.map(option => {
      const n = count(counts[option.key])
      return { key: String(option.key), text: String(option.text ?? ''), count: n, share: votes ? n / votes : 0, correct: answer.has(option.key) }
    })
    const right = options.filter(option => option.correct).reduce((sum, option) => sum + option.count, 0)
    const slide = Number(poll.slide) || 0, question = String(poll.question ?? '')
    // A quiz slide is often titled by its question; don't say it twice.
    const slideTitle = titleOf(slide) === question ? null : titleOf(slide)
    return { slide, slideTitle, question, options, votes, correctShare: answer.size && votes ? right / votes : null }
  })

  const bySlide = new Map<number, SlideFeedback>()
  for (const signal of record.signals) {
    if (signal?.kind !== 'lost' && signal?.kind !== 'fast') continue
    const slide = Number(signal.slide) || 0
    const entry = bySlide.get(slide) ?? { slide, title: titleOf(slide), lost: 0, fast: 0 }
    entry[signal.kind]++
    bySlide.set(slide, entry)
  }
  const feedback = [...bySlide.values()].sort((a, b) => a.slide - b.slide)
  const started = Date.parse(record.startedAt), ended = Date.parse(record.endedAt)
  return {
    title: String(record.title || record.deck?.file || record.code || ''),
    deckFile: typeof record.deck?.file === 'string' ? record.deck.file : null,
    startedAt: record.startedAt,
    minutes: Number.isFinite(started) && Number.isFinite(ended) && ended > started ? Math.round((ended - started) / 60000) : 0,
    participants: count(record.participants),
    polls,
    feedback,
    lost: feedback.reduce((sum, entry) => sum + entry.lost, 0),
    fast: feedback.reduce((sum, entry) => sum + entry.fast, 0),
  }
}

/** File name for a downloaded record: the deck name and the session stamp. */
export function recordFileName(id: string, deckFile: string | null): string {
  const base = (deckFile || 'session').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-')
  return `${base}-${id.replace(/^[A-Z0-9]+-/, '')}.json`
}
