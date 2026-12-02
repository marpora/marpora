// Marpora Cloud: teacher accounts and classroom records.
//
// Teachers sign in with a six-digit code sent by email; the first sign-in needs
// an invite. The desktop app keeps the returned token in the OS keychain and
// uploads each live session record after saving it next to the deck. The
// service stores only the teacher's email, course names, device labels and the
// records themselves (students appear only as p1, p2, …). See
// docs/accounts-design.md.

import { sendLoginCode } from './email.js'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const CODE_TTL = 10 * MINUTE
const TOKEN_TTL = 90 * DAY
const MAX_ATTEMPTS = 5
const SENDS_PER_10_MINUTES = 3
const SENDS_PER_DAY = 10
const MAX_SMALL_BODY = 4096
const MAX_UPLOAD = 1_500_000
const MAX_RECORD = 1_000_000
const MAX_COURSES = 200
const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,63}$/
const RECORD_ID = /^[A-Z0-9]{6}-\d{8}-\d{6}Z$/
const COURSE_ID = /^c-[a-z0-9]{16}$/
const DEVICE_ID = /^d-[a-z0-9]{16}$/
const TOKEN = /^Bearer\s+([A-Za-z0-9_-]{40,64})$/i
const ORIGINS = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost', 'http://127.0.0.1:1420', 'http://localhost:1420'])

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code }
}

const now = () => Date.now()
const iso = time => new Date(time).toISOString()
const clip = (value, length) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length)
const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('')
const encode = text => new TextEncoder().encode(text)

function randomId(prefix) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  return `${prefix}-${Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => alphabet[byte % 36]).join('')}`
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function randomDigits() {
  // Rejection sampling keeps every code equally likely.
  const limit = 4_294_000_000
  for (;;) {
    const [value] = crypto.getRandomValues(new Uint32Array(1))
    if (value < limit) return String(value % 1_000_000).padStart(6, '0')
  }
}
export async function sha256(text) { return hex(await crypto.subtle.digest('SHA-256', encode(text))) }
async function codeMac(env, email, code) {
  if (!env.CODE_SECRET) throw new Error('CODE_SECRET is not configured')
  const key = await crypto.subtle.importKey('raw', encode(env.CODE_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, encode(`${email}\n${code}`)))
}
function sameText(a, b) {
  const left = encode(a), right = encode(b)
  return left.length === right.length && crypto.subtle.timingSafeEqual(left, right)
}
/** Normalized email address, or a 400. */
export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase()
  if (email.length > 254 || !EMAIL.test(email)) throw new HttpError(400, 'invalid_email')
  return email
}
/** Record file stamp (YYYYMMDD-HHMMSSZ) for an ISO time, as the desktop app names files. */
export function recordStamp(time) {
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '').replace('T', '-')
}

function corsHeaders(request, env) {
  const origin = request.headers.get('origin')
  // DEV_ORIGINS is set only by the local dev server (scripts/dev.mjs), for test editors.
  const allowed = origin && (ORIGINS.has(origin) || (env.DEV_ORIGINS || '').split(',').includes(origin))
  if (!allowed) return { vary: 'origin' }
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  }
}
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const empty = (status = 204) => new Response(null, { status, headers: { 'cache-control': 'no-store' } })

async function readJson(request, limit) {
  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > limit) throw new HttpError(413, 'too_large')
  const text = await request.text()
  if (text.length > limit) throw new HttpError(413, 'too_large')
  try {
    const value = JSON.parse(text || '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object')
    return value
  } catch { throw new HttpError(400, 'invalid_json') }
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    let response
    try { response = await route(request, env, ctx) }
    catch (error) {
      if (error instanceof HttpError) response = json({ error: error.code }, error.status)
      else { console.error('unhandled', error instanceof Error ? error.message : error); response = json({ error: 'internal' }, 500) }
    }
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value)
    response.headers.set('x-content-type-options', 'nosniff')
    return response
  },
}

async function route(request, env, ctx) {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method
  if (path === '/healthz') return new Response('ok', { headers: { 'cache-control': 'no-store' } })
  if (path === '/v1/auth/code' && method === 'POST') return requestCode(request, env, ctx)
  if (path === '/v1/auth/verify' && method === 'POST') return verifyCode(request, env)
  if (!path.startsWith('/v1/')) throw new HttpError(404, 'not_found')

  const user = await authenticate(request, env)
  if (path === '/v1/auth/logout' && method === 'POST') {
    await env.DB.prepare('DELETE FROM tokens WHERE id = ?').bind(user.tokenId).run()
    return empty()
  }
  if (path === '/v1/me' && method === 'GET') return me(env, user)
  if (path === '/v1/me' && method === 'DELETE') return deleteAccount(request, env, user)
  const device = path.match(/^\/v1\/me\/devices\/([^/]+)$/)
  if (device && method === 'DELETE') {
    if (!DEVICE_ID.test(device[1])) throw new HttpError(404, 'not_found')
    const result = await env.DB.prepare('DELETE FROM tokens WHERE id = ? AND user_id = ?').bind(device[1], user.id).run()
    if (!result.meta.changes) throw new HttpError(404, 'not_found')
    return empty()
  }
  if (path === '/v1/courses' && method === 'GET') return listCourses(env, user)
  if (path === '/v1/courses' && method === 'POST') return createCourse(request, env, user)
  const course = path.match(/^\/v1\/courses\/([^/]+)$/)
  if (course && method === 'PATCH') return updateCourse(request, env, user, course[1])
  if (path === '/v1/records' && method === 'GET') return listRecords(url, env, user)
  const record = path.match(/^\/v1\/records\/([^/]+)$/)
  if (record) {
    if (!RECORD_ID.test(record[1])) throw new HttpError(404, 'not_found')
    if (method === 'PUT') return putRecord(request, env, user, record[1])
    if (method === 'GET') return getRecord(env, user, record[1])
    if (method === 'DELETE') return deleteRecord(env, user, record[1])
  }
  throw new HttpError(404, 'not_found')
}

// ---------------------------------------------------------------- sign-in --

async function limitAddress(request, env) {
  if (!env.LIMITER) return
  const address = request.headers.get('cf-connecting-ip') || 'unknown'
  const { success } = await env.LIMITER.limit({ key: address })
  if (!success) throw new HttpError(429, 'too_many_requests')
}

async function requestCode(request, env, ctx) {
  const body = await readJson(request, MAX_SMALL_BODY)
  const email = normalizeEmail(body.email)
  const invite = clip(body.invite, 64).toUpperCase()
  const language = clip(body.language, 16)
  await limitAddress(request, env)
  const db = env.DB, time = now()
  // Count every request, allowed or not, so the limit says nothing about
  // whether an address is registered.
  await db.prepare('DELETE FROM code_sends WHERE sent_at < ?').bind(iso(time - DAY)).run()
  const counts = await db.prepare('SELECT COUNT(*) AS day, COALESCE(SUM(sent_at > ?), 0) AS recent FROM code_sends WHERE email = ?').bind(iso(time - 10 * MINUTE), email).first()
  if (counts.day >= SENDS_PER_DAY || counts.recent >= SENDS_PER_10_MINUTES) throw new HttpError(429, 'too_many_requests')
  await db.prepare('INSERT INTO code_sends (email, sent_at) VALUES (?, ?)').bind(email, iso(time)).run()

  const accepted = json({ ok: true }, 202)
  const user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()
  let inviteId = null
  if (!user) {
    if (!invite) return accepted
    const row = await db.prepare('SELECT id FROM invites WHERE code_hash = ? AND uses < max_uses AND (expires_at IS NULL OR expires_at > ?)').bind(await sha256(invite), iso(time)).first()
    if (!row) return accepted
    inviteId = row.id
  }
  const code = randomDigits()
  await db.prepare(`INSERT INTO login_codes (email, code_hmac, invite_id, expires_at, attempts) VALUES (?, ?, ?, ?, 0)
    ON CONFLICT(email) DO UPDATE SET code_hmac = excluded.code_hmac, invite_id = excluded.invite_id, expires_at = excluded.expires_at, attempts = 0`)
    .bind(email, await codeMac(env, email, code), inviteId, iso(time + CODE_TTL)).run()
  // Sending after the response keeps the timing the same for every address.
  ctx.waitUntil(sendLoginCode(env, email, code, language).catch(error => console.error('sign-in email failed', error.message)))
  return accepted
}

/** Spend a sign-in code: true when it matched. Wrong guesses use up attempts. */
async function spendCode(env, email, code) {
  const db = env.DB, time = now()
  const row = await db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ? AND attempts < ? AND expires_at > ? RETURNING code_hmac')
    .bind(email, MAX_ATTEMPTS, iso(time)).first()
  if (!row || !/^\d{6}$/.test(code) || !sameText(row.code_hmac, await codeMac(env, email, code))) return null
  // Only one concurrent request can delete the row and win.
  return db.prepare('DELETE FROM login_codes WHERE email = ? AND code_hmac = ? RETURNING invite_id').bind(email, row.code_hmac).first()
}

async function verifyCode(request, env) {
  const body = await readJson(request, MAX_SMALL_BODY)
  const email = normalizeEmail(body.email)
  const code = String(body.code ?? '').replace(/\s+/g, '')
  const device = clip(body.device, 80) || 'Marpora'
  await limitAddress(request, env)
  const spent = await spendCode(env, email, code)
  if (!spent) throw new HttpError(400, 'invalid_code')
  const db = env.DB, time = now()
  let user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()
  if (!user) {
    const invite = spent.invite_id && await db.prepare('UPDATE invites SET uses = uses + 1 WHERE id = ? AND uses < max_uses AND (expires_at IS NULL OR expires_at > ?) RETURNING id')
      .bind(spent.invite_id, iso(time)).first()
    if (!invite) throw new HttpError(400, 'invalid_invite')
    await db.prepare('INSERT INTO users (id, email, created_at, last_seen_at, invite_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING')
      .bind(randomId('u'), email, iso(time), iso(time), invite.id).run()
    user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()
  }
  const token = randomToken(), expiresAt = iso(time + TOKEN_TTL)
  await db.batch([
    db.prepare('DELETE FROM tokens WHERE user_id = ? AND expires_at <= ?').bind(user.id, iso(time)),
    db.prepare('INSERT INTO tokens (id, user_id, token_hash, device, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(randomId('d'), user.id, await sha256(token), device, iso(time), iso(time), expiresAt),
    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(iso(time), user.id),
  ])
  return json({ token, email, expiresAt })
}

async function authenticate(request, env) {
  const token = (request.headers.get('authorization') || '').match(TOKEN)?.[1]
  if (!token) throw new HttpError(401, 'unauthorized')
  const db = env.DB, time = now()
  const row = await db.prepare(`SELECT t.id AS token_id, t.last_used_at, u.id AS user_id, u.email FROM tokens t JOIN users u ON u.id = t.user_id
    WHERE t.token_hash = ? AND t.expires_at > ?`).bind(await sha256(token), iso(time)).first()
  if (!row) throw new HttpError(401, 'unauthorized')
  // Sliding expiry, written at most hourly to save D1 writes.
  if (Date.parse(row.last_used_at) < time - HOUR) {
    await db.batch([
      db.prepare('UPDATE tokens SET last_used_at = ?, expires_at = ? WHERE id = ?').bind(iso(time), iso(time + TOKEN_TTL), row.token_id),
      db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(iso(time), row.user_id),
    ])
  }
  return { id: row.user_id, email: row.email, tokenId: row.token_id }
}

async function me(env, user) {
  const db = env.DB
  const [account, devices] = await db.batch([
    db.prepare('SELECT email, created_at FROM users WHERE id = ?').bind(user.id),
    db.prepare('SELECT id, device, created_at, last_used_at, expires_at FROM tokens WHERE user_id = ? AND expires_at > ? ORDER BY last_used_at DESC').bind(user.id, iso(now())),
  ])
  const row = account.results[0]
  return json({
    email: row.email,
    createdAt: row.created_at,
    devices: devices.results.map(device => ({ id: device.id, name: device.device, createdAt: device.created_at, lastUsedAt: device.last_used_at, expiresAt: device.expires_at, current: device.id === user.tokenId })),
  })
}

async function deleteAccount(request, env, user) {
  // A fresh code proves the person at the keyboard still controls the address.
  const body = await readJson(request, MAX_SMALL_BODY)
  if (!await spendCode(env, user.email, String(body.code ?? '').replace(/\s+/g, ''))) throw new HttpError(400, 'invalid_code')
  const db = env.DB
  await db.batch([
    db.prepare('DELETE FROM records WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM courses WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM tokens WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM code_sends WHERE email = ?').bind(user.email),
    db.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ])
  return empty()
}

// ---------------------------------------------------------------- courses --

const courseJson = row => ({ id: row.id, name: row.name, createdAt: row.created_at, archived: !!row.archived_at, records: row.records ?? 0 })

async function listCourses(env, user) {
  const { results } = await env.DB.prepare(`SELECT c.id, c.name, c.created_at, c.archived_at, COUNT(r.id) AS records FROM courses c
    LEFT JOIN records r ON r.user_id = c.user_id AND r.course_id = c.id WHERE c.user_id = ? GROUP BY c.id ORDER BY c.created_at`).bind(user.id).all()
  return json({ courses: results.map(courseJson) })
}

async function createCourse(request, env, user) {
  const body = await readJson(request, MAX_SMALL_BODY)
  const name = clip(body.name, 120)
  if (!name) throw new HttpError(400, 'invalid_name')
  const db = env.DB
  const { count } = await db.prepare('SELECT COUNT(*) AS count FROM courses WHERE user_id = ?').bind(user.id).first()
  if (count >= MAX_COURSES) throw new HttpError(409, 'too_many_courses')
  const row = { id: randomId('c'), name, created_at: iso(now()), archived_at: null }
  await db.prepare('INSERT INTO courses (id, user_id, name, created_at) VALUES (?, ?, ?, ?)').bind(row.id, user.id, row.name, row.created_at).run()
  return json(courseJson(row), 201)
}

async function updateCourse(request, env, user, id) {
  if (!COURSE_ID.test(id)) throw new HttpError(404, 'not_found')
  const body = await readJson(request, MAX_SMALL_BODY)
  const db = env.DB
  const current = await db.prepare('SELECT id, name, created_at, archived_at FROM courses WHERE id = ? AND user_id = ?').bind(id, user.id).first()
  if (!current) throw new HttpError(404, 'not_found')
  const name = body.name === undefined ? current.name : clip(body.name, 120)
  if (!name) throw new HttpError(400, 'invalid_name')
  const archivedAt = body.archived === undefined ? current.archived_at : body.archived ? current.archived_at || iso(now()) : null
  await db.prepare('UPDATE courses SET name = ?, archived_at = ? WHERE id = ? AND user_id = ?').bind(name, archivedAt, id, user.id).run()
  return json(courseJson({ ...current, name, archived_at: archivedAt }))
}

// ---------------------------------------------------------------- records --

/** Validate a version 1 or 2 live session record; returns its summary columns. */
export function recordSummary(id, record) {
  if (!record || typeof record !== 'object' || (record.version !== 1 && record.version !== 2)) throw new HttpError(400, 'invalid_record')
  const { code, startedAt, endedAt, participants, polls, signals } = record
  if (typeof code !== 'string' || !Array.isArray(polls) || !Array.isArray(signals) || !Number.isInteger(participants) || participants < 0) throw new HttpError(400, 'invalid_record')
  if (typeof startedAt !== 'string' || typeof endedAt !== 'string' || Number.isNaN(Date.parse(endedAt))) throw new HttpError(400, 'invalid_record')
  // The ID is the desktop file stamp, so a record can only be stored under its own name.
  if (id !== `${code}-${recordStamp(startedAt)}`) throw new HttpError(400, 'record_id_mismatch')
  const deck = record.deck && typeof record.deck === 'object' ? record.deck : {}
  return {
    deck_file: clip(deck.file, 255) || null,
    deck_sha256: /^[a-f0-9]{64}$/.test(deck.sha256 || '') ? deck.sha256 : null,
    title: clip(record.title, 200) || null,
    started_at: new Date(startedAt).toISOString(),
    ended_at: new Date(endedAt).toISOString(),
    participants,
    polls: polls.length,
    signals: signals.length,
    // "Didn't follow": lost-here taps plus slides named least clear after a question (version 2).
    lost: signals.filter(signal => signal?.kind === 'lost').length
      + polls.reduce((sum, poll) => sum + (Array.isArray(poll?.unclear?.votes) ? poll.unclear.votes.filter(vote => Number.isInteger(vote?.slide)).length : 0), 0),
    fast: signals.filter(signal => signal?.kind === 'fast').length,
  }
}

const recordJson = row => ({
  id: row.id, course: row.course_id, title: row.title, deckFile: row.deck_file, deckSha256: row.deck_sha256,
  startedAt: row.started_at, endedAt: row.ended_at, participants: row.participants, polls: row.polls, signals: row.signals, lost: row.lost ?? 0, fast: row.fast ?? 0, uploadedAt: row.uploaded_at,
})

async function putRecord(request, env, user, id) {
  const body = await readJson(request, MAX_UPLOAD)
  const summary = recordSummary(id, body.record)
  const text = JSON.stringify(body.record)
  if (encode(text).length > MAX_RECORD) throw new HttpError(413, 'too_large')
  const db = env.DB
  let course = null
  if (body.course !== undefined && body.course !== null) {
    if (!COURSE_ID.test(String(body.course)) || !await db.prepare('SELECT 1 FROM courses WHERE id = ? AND user_id = ?').bind(body.course, user.id).first()) throw new HttpError(400, 'unknown_course')
    course = body.course
  }
  const uploadedAt = iso(now())
  await db.prepare(`INSERT INTO records (user_id, id, course_id, deck_file, deck_sha256, title, started_at, ended_at, participants, polls, signals, lost, fast, body, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, id) DO UPDATE SET course_id = excluded.course_id, deck_file = excluded.deck_file, deck_sha256 = excluded.deck_sha256, title = excluded.title,
      started_at = excluded.started_at, ended_at = excluded.ended_at, participants = excluded.participants, polls = excluded.polls, signals = excluded.signals, lost = excluded.lost, fast = excluded.fast,
      body = excluded.body, uploaded_at = excluded.uploaded_at`)
    .bind(user.id, id, course, summary.deck_file, summary.deck_sha256, summary.title, summary.started_at, summary.ended_at, summary.participants, summary.polls, summary.signals, summary.lost, summary.fast, text, uploadedAt).run()
  return json(recordJson({ id, course_id: course, uploaded_at: uploadedAt, ...summary }))
}

async function listRecords(url, env, user) {
  const course = url.searchParams.get('course')
  const before = url.searchParams.get('before')
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 50))
  const where = ['user_id = ?'], values = [user.id]
  if (course === 'none') where.push('course_id IS NULL')
  else if (course) { if (!COURSE_ID.test(course)) throw new HttpError(400, 'unknown_course'); where.push('course_id = ?'); values.push(course) }
  if (before) { if (Number.isNaN(Date.parse(before))) throw new HttpError(400, 'invalid_before'); where.push('started_at < ?'); values.push(new Date(before).toISOString()) }
  // Summary columns only: listing never reads record bodies.
  const { results } = await env.DB.prepare(`SELECT id, course_id, deck_file, deck_sha256, title, started_at, ended_at, participants, polls, signals, lost, fast, uploaded_at
    FROM records WHERE ${where.join(' AND ')} ORDER BY started_at DESC LIMIT ?`).bind(...values, limit + 1).all()
  const page = results.slice(0, limit)
  return json({ records: page.map(recordJson), next: results.length > limit ? page.at(-1).started_at : null })
}

async function getRecord(env, user, id) {
  const row = await env.DB.prepare('SELECT * FROM records WHERE user_id = ? AND id = ?').bind(user.id, id).first()
  if (!row) throw new HttpError(404, 'not_found')
  return json({ ...recordJson(row), record: JSON.parse(row.body) })
}

async function deleteRecord(env, user, id) {
  const result = await env.DB.prepare('DELETE FROM records WHERE user_id = ? AND id = ?').bind(user.id, id).run()
  if (!result.meta.changes) throw new HttpError(404, 'not_found')
  return empty()
}
