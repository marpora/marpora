// Marpora Live: anonymous classroom responses for a running presentation.
//
// One Durable Object per session (named by its join code) keeps the session in
// SQLite and holds every WebSocket with hibernation. The presenter
// authenticates with a host token in its first message; students are
// anonymous and identified only by a random device token their browser keeps.
// Ending a session returns the full record to the presenter; the object then
// deletes everything after a grace period. Sessions nobody ends expire too.
//
// Students mostly look at their phones when a question is open, so feedback is
// gathered there: every question has an "I don't know" choice, and after the
// answer is revealed students may name the slide since the previous question
// that was least clear to them. A single "lost here" button covers the rest.

import { DurableObject } from 'cloudflare:workers'
import { joinPage, joinScript, joinStyle } from './page.js'

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE = /^[A-Z0-9]{6}$/
const DEVICE = /^[A-Za-z0-9_-]{8,64}$/
const IDLE_EXPIRY = 12 * 60 * 60 * 1000
const ENDED_EXPIRY = 24 * 60 * 60 * 1000
const MAX_PARTICIPANTS = 1000
const MAX_MESSAGE = 4096
const SIGNAL_COOLDOWN = 15 * 1000
const SIGNALS = new Set(['lost'])
/** The "I don't know" choice every question offers besides its options. */
const DONT_KNOW = '?'
const MAX_SEGMENT = 40

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' }
const json = (body, status = 200) => Response.json(body, { status, headers: { ...cors, 'cache-control': 'no-store' } })

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
async function digest(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}
const clip = (value, length) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length)
const iso = time => (time ? new Date(time).toISOString() : null)

function pageHeaders(url, type) {
  const socket = `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`
  return {
    'content-type': type,
    'cache-control': type.startsWith('text/html') ? 'no-store' : 'public, max-age=300',
    'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' ${socket}; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    if (path === '/api/sessions' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}))
      const title = clip(body.title, 120) || 'Marpora'
      const hostToken = randomToken()
      const tokenHash = await digest(hostToken)
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = randomCode()
        if (await env.SESSIONS.getByName(code).create({ code, title, tokenHash })) {
          return json({ code, hostToken, joinUrl: `${url.origin}/j/${code}` }, 201)
        }
      }
      return json({ error: 'busy' }, 503)
    }

    const api = path.match(/^\/api\/sessions\/([A-Z0-9]{6})\/(host|join|end)$/)
    if (api) {
      const [, code, action] = api
      const stub = env.SESSIONS.getByName(code)
      if (action === 'end') {
        if (request.method !== 'POST') return json({ error: 'method' }, 405)
        const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
        const record = token ? await stub.end(await digest(token)) : null
        return record ? json(record) : json({ error: 'forbidden' }, 403)
      }
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'websocket' }, 426)
      return stub.fetch(request)
    }

    if (request.method === 'GET' && path === '/join.js') return new Response(joinScript, { headers: pageHeaders(url, 'text/javascript; charset=utf-8') })
    if (request.method === 'GET' && path === '/join.css') return new Response(joinStyle, { headers: pageHeaders(url, 'text/css; charset=utf-8') })
    const join = path.match(/^\/(?:j\/?([A-Za-z0-9]{0,6}))?\/?$/)
    if (request.method === 'GET' && join) {
      const code = (join[1] || '').toUpperCase()
      if (join[1] && join[1] !== code) return Response.redirect(`${url.origin}/j/${code}`, 302)
      return new Response(joinPage(CODE.test(code) ? code : ''), { headers: pageHeaders(url, 'text/html; charset=utf-8') })
    }
    if (path === '/healthz') return new Response('ok', { headers: { 'cache-control': 'no-store' } })
    return new Response('Not found', { status: 404 })
  },
}

export class LiveSession extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS participants (device TEXT PRIMARY KEY, alias TEXT NOT NULL UNIQUE, joined_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS polls (id INTEGER PRIMARY KEY AUTOINCREMENT, slide INTEGER NOT NULL, slide_id TEXT, question TEXT NOT NULL, options TEXT NOT NULL, answer TEXT NOT NULL, opened_at INTEGER NOT NULL, closed_at INTEGER, revealed INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS votes (poll_id INTEGER NOT NULL, participant TEXT NOT NULL, choice TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (poll_id, participant));
        CREATE TABLE IF NOT EXISTS signals (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, slide INTEGER NOT NULL, slide_id TEXT, participant TEXT NOT NULL, at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS segments (poll_id INTEGER PRIMARY KEY, slides TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS unclear (poll_id INTEGER NOT NULL, participant TEXT NOT NULL, slide INTEGER, at INTEGER NOT NULL, PRIMARY KEY (poll_id, participant));
      `)
    })
  }

  meta(key) { return this.sql.exec('SELECT value FROM meta WHERE key = ?', key).toArray()[0]?.value ?? null }
  setMeta(key, value) { this.sql.exec('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value)) }

  /** Claim this object for a new session; false if the code is taken. */
  async create({ code, title, tokenHash }) {
    if (this.meta('token')) return false
    this.setMeta('code', code); this.setMeta('title', title); this.setMeta('token', tokenHash); this.setMeta('created', Date.now())
    await this.ctx.storage.setAlarm(Date.now() + IDLE_EXPIRY)
    return true
  }

  /** End the session (idempotent) and return the record for the presenter. */
  async end(tokenHash) {
    if (!this.meta('token') || this.meta('token') !== tokenHash) return null
    if (!this.meta('ended')) {
      const now = Date.now()
      this.sql.exec('UPDATE polls SET closed_at = ? WHERE closed_at IS NULL', now)
      this.setMeta('ended', now)
      await this.ctx.storage.setAlarm(now + ENDED_EXPIRY)
      for (const socket of this.ctx.getWebSockets()) {
        const role = socket.deserializeAttachment()?.role
        if (role === 'student') this.sendStudent(socket)
        try { socket.close(1000, 'ended') } catch { /* Already closed. */ }
      }
    }
    return this.record()
  }

  async alarm() {
    for (const socket of this.ctx.getWebSockets()) { try { socket.close(1001, 'expired') } catch { /* Already closed. */ } }
    await this.ctx.storage.deleteAll()
  }

  async fetch(request) {
    const role = new URL(request.url).pathname.endsWith('/host') ? 'pending-host' : 'student'
    if (!this.meta('token')) return new Response('Unknown session', { status: 404 })
    if (this.meta('ended')) return new Response('Session ended', { status: 410 })
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ role, participant: null })
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(socket, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE || this.meta('ended')) return
    let message
    try { message = JSON.parse(raw) } catch { return }
    if (!message || typeof message !== 'object') return
    const attachment = socket.deserializeAttachment() || {}

    if (attachment.role === 'pending-host') {
      if (message.type === 'auth' && typeof message.token === 'string' && await digest(message.token) === this.meta('token')) {
        socket.serializeAttachment({ role: 'host' })
        this.sendHost(socket)
      } else socket.close(4003, 'forbidden')
      return
    }

    if (attachment.role === 'host') {
      const now = Date.now()
      if (message.type === 'slide' && Number.isInteger(message.index) && message.index >= 0) {
        this.setMeta('slide', JSON.stringify({ index: message.index, id: clip(message.id, 64) || null, title: clip(message.title, 200) }))
        this.broadcast()
      } else if (message.type === 'open' && Number.isInteger(message.slide) && Array.isArray(message.options)) {
        const options = message.options.slice(0, 8).map((option, index) => ({ key: String.fromCharCode(65 + index), text: clip(option?.text, 200) }))
        if (options.length < 2) return
        const keys = new Set(options.map(option => option.key))
        const answer = (Array.isArray(message.answer) ? message.answer : []).map(String).filter(key => keys.has(key))
        this.sql.exec('UPDATE polls SET closed_at = ? WHERE closed_at IS NULL', now)
        const id = this.sql.exec('INSERT INTO polls (slide, slide_id, question, options, answer, opened_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', message.slide, clip(message.slideId, 64) || null, clip(message.question, 300), JSON.stringify(options), JSON.stringify(answer), now).one().id
        this.setMeta('poll', id)
        this.broadcast()
      } else if (message.type === 'close') {
        this.sql.exec('UPDATE polls SET closed_at = ? WHERE id = ? AND closed_at IS NULL', now, Number(this.meta('poll')) || 0)
        this.broadcast()
      } else if (message.type === 'reveal') {
        const id = Number(this.meta('poll')) || 0
        this.sql.exec('UPDATE polls SET closed_at = COALESCE(closed_at, ?), revealed = 1 WHERE id = ?', now, id)
        // The slides taught since the previous question, for "which part was least clear?".
        const seen = new Set()
        const slides = (Array.isArray(message.segment) ? message.segment : []).slice(0, MAX_SEGMENT)
          .filter(slide => Number.isInteger(slide?.index) && slide.index >= 0 && !seen.has(slide.index) && seen.add(slide.index))
          .map(slide => ({ index: slide.index, id: clip(slide.id, 64) || null, title: clip(slide.title, 200) }))
        if (id && slides.length && !this.segment(id)) this.sql.exec('INSERT INTO segments (poll_id, slides) VALUES (?, ?)', id, JSON.stringify(slides))
        this.broadcast()
      }
      return
    }

    if (attachment.role !== 'student') return
    if (message.type === 'hello') {
      if (attachment.participant || typeof message.device !== 'string' || !DEVICE.test(message.device)) return
      let alias = this.sql.exec('SELECT alias FROM participants WHERE device = ?', message.device).toArray()[0]?.alias
      if (!alias) {
        const count = this.sql.exec('SELECT COUNT(*) AS n FROM participants').one().n
        if (count >= MAX_PARTICIPANTS) { socket.close(4029, 'full'); return }
        alias = `p${count + 1}`
        this.sql.exec('INSERT INTO participants (device, alias, joined_at) VALUES (?, ?, ?)', message.device, alias, Date.now())
      }
      socket.serializeAttachment({ role: 'student', participant: alias })
      this.sendStudent(socket)
      this.updateHosts()
      return
    }
    const participant = attachment.participant
    if (!participant) return
    if (message.type === 'vote') {
      const poll = this.currentPoll()
      if (!poll || poll.id !== message.poll || poll.closed_at || (message.choice !== DONT_KNOW && !JSON.parse(poll.options).some(option => option.key === message.choice))) return
      this.sql.exec('INSERT INTO votes (poll_id, participant, choice, at) VALUES (?, ?, ?, ?) ON CONFLICT(poll_id, participant) DO UPDATE SET choice = excluded.choice, at = excluded.at', poll.id, participant, message.choice, Date.now())
      this.sendStudent(socket)
      this.updateHosts()
    } else if (message.type === 'unclear') {
      // A slide index from the revealed question's segment, or null for "all clear".
      const poll = this.currentPoll()
      const segment = poll && poll.id === message.poll && poll.revealed ? this.segment(poll.id) : null
      if (!segment || (message.slide !== null && !segment.some(slide => slide.index === message.slide))) return
      this.sql.exec('INSERT INTO unclear (poll_id, participant, slide, at) VALUES (?, ?, ?, ?) ON CONFLICT(poll_id, participant) DO UPDATE SET slide = excluded.slide, at = excluded.at', poll.id, participant, message.slide, Date.now())
      this.sendStudent(socket)
      this.updateHosts()
    } else if (message.type === 'signal' && SIGNALS.has(message.kind)) {
      const slide = this.slide()
      const last = this.sql.exec('SELECT MAX(at) AS at FROM signals WHERE participant = ? AND kind = ? AND slide = ?', participant, message.kind, slide.index).one().at
      if (last && Date.now() - last < SIGNAL_COOLDOWN) return
      this.sql.exec('INSERT INTO signals (kind, slide, slide_id, participant, at) VALUES (?, ?, ?, ?, ?)', message.kind, slide.index, slide.id, participant, Date.now())
      socket.send(JSON.stringify({ type: 'signaled', kind: message.kind }))
      this.updateHosts()
    }
  }

  async webSocketClose(socket, code) {
    try { socket.close(code === 1005 ? 1000 : code, 'closing') } catch { /* Already closed. */ }
    this.updateHosts()
  }

  async webSocketError() { this.updateHosts() }

  slide() {
    try { return JSON.parse(this.meta('slide') || '') } catch { return { index: 0, id: null, title: '' } }
  }
  segment(pollId) {
    const row = this.sql.exec('SELECT slides FROM segments WHERE poll_id = ?', pollId).toArray()[0]
    return row ? JSON.parse(row.slides) : null
  }
  /** Votes per segment slide (most first) and "all clear" votes for a question. */
  unclearSummary(pollId) {
    const segment = this.segment(pollId)
    if (!segment) return null
    const counts = new Map(), all = { clear: 0, votes: 0 }
    for (const row of this.sql.exec('SELECT slide, COUNT(*) AS n FROM unclear WHERE poll_id = ? GROUP BY slide', pollId)) {
      all.votes += row.n
      if (row.slide === null) all.clear = row.n; else counts.set(row.slide, row.n)
    }
    return { slides: segment.map(slide => ({ ...slide, count: counts.get(slide.index) || 0 })).sort((a, b) => b.count - a.count || a.index - b.index), ...all }
  }
  currentPoll() { return this.sql.exec('SELECT * FROM polls WHERE id = ?', Number(this.meta('poll')) || 0).toArray()[0] ?? null }
  counts(pollId) {
    const counts = {}
    for (const row of this.sql.exec('SELECT choice, COUNT(*) AS n FROM votes WHERE poll_id = ? GROUP BY choice', pollId)) counts[row.choice] = row.n
    return counts
  }
  sockets(role) { return this.ctx.getWebSockets().filter(socket => socket.deserializeAttachment()?.role === role) }

  hostState() {
    const poll = this.currentPoll()
    const slide = this.slide()
    const signals = { lost: 0 }
    for (const row of this.sql.exec("SELECT COUNT(DISTINCT participant) AS n FROM signals WHERE slide = ? AND kind = 'lost'", slide.index)) signals.lost = row.n
    const counts = poll ? this.counts(poll.id) : {}
    return {
      type: 'state',
      participants: this.sockets('student').filter(socket => socket.deserializeAttachment()?.participant).length,
      signals,
      ended: !!this.meta('ended'),
      poll: poll && { id: poll.id, slide: poll.slide, slideId: poll.slide_id, question: poll.question, options: JSON.parse(poll.options), answer: JSON.parse(poll.answer), open: !poll.closed_at, revealed: !!poll.revealed, counts, responses: Object.values(counts).reduce((sum, n) => sum + n, 0), unclear: this.unclearSummary(poll.id) },
    }
  }
  sendHost(socket) { try { socket.send(JSON.stringify(this.hostState())) } catch { /* Closing. */ } }
  updateHosts() { const state = JSON.stringify(this.hostState()); for (const socket of this.sockets('host')) { try { socket.send(state) } catch { /* Closing. */ } } }

  sendStudent(socket) {
    const participant = socket.deserializeAttachment()?.participant
    if (!participant) return
    const poll = this.currentPoll()
    const mine = poll ? this.sql.exec('SELECT choice FROM votes WHERE poll_id = ? AND participant = ?', poll.id, participant).toArray()[0]?.choice ?? null : null
    const segment = poll?.revealed ? this.segment(poll.id) : null
    const unclear = segment ? this.sql.exec('SELECT slide FROM unclear WHERE poll_id = ? AND participant = ?', poll.id, participant).toArray()[0] : undefined
    const slide = this.slide()
    try {
      socket.send(JSON.stringify({
        type: 'state',
        title: this.meta('title'),
        slide: { index: slide.index, title: slide.title },
        ended: !!this.meta('ended'),
        poll: poll && { id: poll.id, question: poll.question, options: JSON.parse(poll.options), open: !poll.closed_at, revealed: !!poll.revealed, answer: poll.revealed ? JSON.parse(poll.answer) : [], counts: poll.revealed ? this.counts(poll.id) : null, mine,
          // Asked after the reveal; `chosen` is a slide index, 'clear', or null before answering.
          unclear: segment && { slides: segment.map(({ index, title }) => ({ index, title })), chosen: unclear === undefined ? null : unclear.slide ?? 'clear' } },
      }))
    } catch { /* Closing. */ }
  }
  broadcast() { for (const socket of this.sockets('student')) this.sendStudent(socket); this.updateHosts() }

  record() {
    const polls = this.sql.exec('SELECT * FROM polls ORDER BY id').toArray().map(poll => ({
      slide: poll.slide,
      slideId: poll.slide_id,
      question: poll.question,
      options: JSON.parse(poll.options),
      answer: JSON.parse(poll.answer),
      openedAt: iso(poll.opened_at),
      closedAt: iso(poll.closed_at),
      counts: this.counts(poll.id),
      votes: this.sql.exec('SELECT participant, choice, at FROM votes WHERE poll_id = ? ORDER BY at', poll.id).toArray().map(vote => ({ participant: vote.participant, choice: vote.choice, at: iso(vote.at) })),
      ...(this.segment(poll.id) ? { unclear: {
        slides: this.segment(poll.id),
        votes: this.sql.exec('SELECT participant, slide, at FROM unclear WHERE poll_id = ? ORDER BY at', poll.id).toArray().map(vote => ({ participant: vote.participant, slide: vote.slide, at: iso(vote.at) })),
      } } : {}),
    }))
    const signals = this.sql.exec('SELECT kind, slide, slide_id, participant, at FROM signals ORDER BY at').toArray().map(signal => ({ kind: signal.kind, slide: signal.slide, slideId: signal.slide_id, participant: signal.participant, at: iso(signal.at) }))
    return {
      version: 2,
      code: this.meta('code'),
      title: this.meta('title'),
      startedAt: iso(Number(this.meta('created'))),
      endedAt: iso(Number(this.meta('ended'))),
      participants: this.sql.exec('SELECT COUNT(*) AS n FROM participants').one().n,
      polls,
      signals,
    }
  }
}
