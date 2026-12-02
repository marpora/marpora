// Live classroom: anonymous audience responses during a presentation.
//
// The presenter creates a session on the Marpora live service and keeps one
// WebSocket open. Students join with a short code and answer check questions,
// where "I don't know" is always a choice. After the answer is revealed they may
// name the slide since the previous question that was least clear; a "lost here"
// button covers the time in between. When the presenter ends
// the session, the full record is written next to the deck, keyed by slide ID,
// and the service deletes its copy. No accounts, names or analytics.
import { assignSlideIds, slideIdReport, type SlideRecord } from './slide-ids.mjs'

export const liveServiceUrl: string = (import.meta.env.VITE_MARPORA_LIVE_URL as string | undefined) || 'https://live.marpora.com'
/** The browser build offers live sessions only when a service is configured explicitly (development, tests). */
export const liveServiceConfigured = !!import.meta.env.VITE_MARPORA_LIVE_URL

export interface QuizOption { key: string; text: string }
export interface Quiz { question: string; options: QuizOption[]; answer: string[] }

const OPTION = /^\(?([A-Ha-h])\s*[.)．、:：]\s*(.+)$/s

/**
 * A check question is a slide with a list whose items start A., B., C. ...
 * in order (`**A.** text`, `A) text` or `(A) text`). The question is the slide
 * heading. `<!-- answer: C -->` optionally names the correct option(s).
 */
export function detectQuiz(section: Element, answer?: string | null): Quiz | null {
  for (const list of Array.from(section.querySelectorAll('ul,ol'))) {
    const items = Array.from(list.children).filter(item => item.tagName === 'LI')
    const options: QuizOption[] = []
    for (const [index, item] of items.entries()) {
      const match = (item.textContent || '').replace(/\s+/g, ' ').trim().match(OPTION)
      if (!match || match[1].toUpperCase() !== String.fromCharCode(65 + index)) { options.length = 0; break }
      options.push({ key: match[1].toUpperCase(), text: match[2].trim().slice(0, 200) })
    }
    if (options.length < 2) continue
    const heading = section.querySelector('h1,h2,h3,h4')?.textContent?.replace(/\s+/g, ' ').trim() || ''
    const keys = new Set(options.map(option => option.key))
    const correct = [...new Set((answer || '').toUpperCase().match(/[A-H]/g) || [])].filter(key => keys.has(key))
    return { question: heading.slice(0, 300), options, answer: correct }
  }
  return null
}

/** One entry per rendered slide; null when the slide has no check question. */
export function quizzesFromHtml(html: string, answers: readonly (string | null)[] = []): (Quiz | null)[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(doc.querySelectorAll('svg[data-marpit-svg]'), (slide, index) => {
    const section = slide.querySelector('section')
    return section ? detectQuiz(section, answers[index]) : null
  })
}

/** The vote key for "I don't know", offered with every question. */
export const DONT_KNOW = '?'
export interface LiveUnclear { slides: Array<LiveSlide & { count: number }>; clear: number; votes: number }
export interface LivePoll { id: number; slide: number; slideId: string | null; question: string; options: QuizOption[]; answer: string[]; open: boolean; revealed: boolean; counts: Record<string, number>; responses: number; unclear?: LiveUnclear | null }
export interface LiveState { code: string; joinUrl: string; connected: boolean; participants: number; poll: LivePoll | null; signals: { lost: number }; ended: boolean }
export interface LiveSlide { index: number; id: string | null; title: string }
export type AudienceOverlay = { kind: 'join'; code: string; url: string } | { kind: 'results'; question: string; options: Array<QuizOption & { count: number }>; answer: string[]; total: number; dontKnow: number }

/** The projected results of the current question. */
export function resultsOverlay(poll: LivePoll): AudienceOverlay {
  return { kind: 'results', question: poll.question, options: poll.options.map(option => ({ ...option, count: poll.counts[option.key] || 0 })), answer: poll.revealed ? poll.answer : [], total: poll.responses, dontKnow: poll.counts[DONT_KNOW] || 0 }
}

/**
 * The slides taught since the previous question, asked about after `slide`'s
 * answer is revealed: everything after the last earlier quiz slide, quizzes excluded.
 */
export function segmentBefore(slide: number, quizzes: readonly (Quiz | null)[], titles: readonly string[], ids: readonly (string | null)[], limit = 40): LiveSlide[] {
  let start = slide - 1
  while (start >= 0 && !quizzes[start]) start--
  const segment: LiveSlide[] = []
  for (let index = start + 1; index < slide; index++) if (!quizzes[index]) segment.push({ index, id: ids[index] ?? null, title: titles[index] || '' })
  return segment.slice(-limit)
}

interface Created { code: string; hostToken: string; joinUrl: string }

/** Presenter side of a live session. Reconnects until stopped. */
export class LiveHost {
  state: LiveState
  private socket: WebSocket | null = null
  private stopped = false
  private retry?: ReturnType<typeof setTimeout>
  private attempts = 0
  private slide: LiveSlide | null = null

  private constructor(private readonly base: string, private readonly created: Created, private readonly changed: (state: LiveState) => void) {
    this.state = { code: created.code, joinUrl: created.joinUrl, connected: false, participants: 0, poll: null, signals: { lost: 0 }, ended: false }
  }

  static async start(title: string, slides: number, changed: (state: LiveState) => void, base = liveServiceUrl): Promise<LiveHost> {
    const response = await fetch(`${base}/api/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: title.slice(0, 120), slides }) })
    if (!response.ok) throw new Error('MAR_PORA:liveUnavailable')
    const created = await response.json() as Created
    if (!/^[A-Z0-9]{6}$/.test(created.code) || typeof created.hostToken !== 'string') throw new Error('MAR_PORA:liveUnavailable')
    const host = new LiveHost(base, created, changed)
    host.connect()
    return host
  }

  private connect() {
    if (this.stopped) return
    const url = new URL(`${this.base}/api/sessions/${this.created.code}/host`)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(url)
    this.socket = socket
    socket.onopen = () => {
      this.attempts = 0
      // The token travels in the first message, never in the URL.
      socket.send(JSON.stringify({ type: 'auth', token: this.created.hostToken }))
      if (this.slide) socket.send(JSON.stringify({ type: 'slide', ...this.slide }))
    }
    socket.onmessage = ({ data }) => {
      try {
        const message = JSON.parse(String(data))
        if (message.type === 'state') this.update({ connected: true, participants: Number(message.participants) || 0, poll: message.poll ?? null, signals: { lost: Number(message.signals?.lost) || 0 }, ended: !!message.ended })
      } catch { /* Ignore malformed frames. */ }
    }
    socket.onclose = () => {
      if (this.socket !== socket) return
      this.socket = null
      this.update({ connected: false })
      if (this.stopped || this.state.ended) return
      this.retry = setTimeout(() => this.connect(), Math.min(10000, 500 * 2 ** this.attempts++))
    }
  }

  private update(patch: Partial<LiveState>) { this.state = { ...this.state, ...patch }; this.changed(this.state) }
  private send(message: object) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)) }

  showSlide(slide: LiveSlide) {
    if (this.slide && this.slide.index === slide.index && this.slide.id === slide.id) return
    this.slide = slide
    this.send({ type: 'slide', ...slide })
  }
  openPoll(slide: LiveSlide, quiz: Quiz) { this.send({ type: 'open', slide: slide.index, slideId: slide.id, question: quiz.question, options: quiz.options, answer: quiz.answer }) }
  closePoll() { this.send({ type: 'close' }) }
  /** Reveal the answer and ask which of `segment` was least clear. */
  reveal(segment: LiveSlide[] = []) { this.send({ type: 'reveal', segment }) }

  /** End the session and return the full record; the service then deletes it. */
  async finish(): Promise<LiveRecord> {
    this.stopped = true
    clearTimeout(this.retry)
    try {
      const response = await fetch(`${this.base}/api/sessions/${this.created.code}/end`, { method: 'POST', headers: { authorization: `Bearer ${this.created.hostToken}` } })
      if (!response.ok) throw new Error('MAR_PORA:liveRecordFailed')
      return await response.json() as LiveRecord
    } finally { this.socket?.close(); this.socket = null; this.update({ connected: false, ended: true }) }
  }

  dispose() { this.stopped = true; clearTimeout(this.retry); this.socket?.close(); this.socket = null }
}

/**
 * What the service returns when a session ends. Version 2 adds the "I don't
 * know" choice (`counts['?']`) and per-question `unclear` votes; version 1
 * records also carry "too fast" signals.
 */
export interface LiveRecord {
  version: 1 | 2
  code: string
  title: string
  startedAt: string
  endedAt: string
  participants: number
  polls: Array<{
    slide: number; slideId: string | null; question: string; options: QuizOption[]; answer: string[]; openedAt: string; closedAt: string | null
    counts: Record<string, number>; votes: Array<{ participant: string; choice: string; at: string }>
    /** The slides since the previous question; a vote's slide is null for "all clear". */
    unclear?: { slides: LiveSlide[]; votes: Array<{ participant: string; slide: number | null; at: string }> }
  }>
  signals: Array<{ kind: 'lost' | 'fast'; slide: number; slideId: string | null; participant: string; at: string }>
}

/** Attach deck context so the record still makes sense after the deck changes. */
export function sessionFile(record: LiveRecord, deck: { path: string | null; slideIds: (string | null)[]; titles: string[]; sha256: string }) {
  const stamp = record.startedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-')
  const name = (deck.path?.split(/[\\/]/).pop() || 'presentation.md').replace(/\.[^.]+$/, '')
  return {
    stamp,
    name: `${name}-${stamp}.json`,
    content: JSON.stringify({ ...record, deck: { file: deck.path?.split(/[\\/]/).pop() ?? null, sha256: deck.sha256, slides: deck.titles.map((title, index) => ({ index, id: deck.slideIds[index] ?? null, title })) } }, null, 2) + '\n',
  }
}

/**
 * The edit that gives every slide a stable ID before a live session, or null
 * when the deck already has one per slide. Records must come from rendering
 * exactly `source`.
 */
export function slideIdUpgrade(source: string, records: SlideRecord[] | undefined): { text: string; ids: string[]; count: number } | null {
  if (!records?.length) return null
  const report = slideIdReport(records)
  if (!report.missing.length && !report.invalid.length && !report.duplicate.length) return null
  const { text, ids, changes } = assignSlideIds(source, records)
  return { text, ids: ids as string[], count: changes.length }
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
