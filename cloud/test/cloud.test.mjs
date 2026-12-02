import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { loginCodeMessage } from '../src/email.js'
import { migrations } from '../scripts/sql.mjs'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const origin = 'http://api.test'


async function start({ upTo = Infinity } = {}) {
  const mail = []
  const mf = new Miniflare(convertV4MiniflareOptions({
    modulesRoot: root,
    modules: [{ type: 'ESModule', path: `${root}index.js` }, { type: 'ESModule', path: `${root}email.js` }],
    compatibilityDate: '2026-09-30',
    d1Databases: ['DB'],
    ratelimits: { LIMITER: { namespace_id: '1001', simple: { limit: 1000, period: 60 } } },
    bindings: { CODE_SECRET: 'test-secret', RESEND_API_KEY: 're_test_key' },
    // Stand-in for Resend: capture what would be sent.
    outboundService: async request => {
      assert.equal(request.url, 'https://api.resend.com/emails')
      assert.equal(request.headers.get('authorization'), 'Bearer re_test_key')
      assert.ok(request.headers.get('idempotency-key'))
      mail.push(await request.json())
      return Response.json({ id: `email-${mail.length}` })
    },
  }))
  const db = await mf.getD1Database('DB')
  for (const statement of migrations(upTo)) await db.prepare(statement).run()
  const migrate = async () => { for (const statement of migrations().slice(migrations(upTo).length)) await db.prepare(statement).run() }
  const call = async (method, path, { body, token, headers = {} } = {}) => {
    const response = await mf.dispatchFetch(`${origin}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null }
  }
  return { mf, db, mail, call, migrate }
}

async function invite(db, code, uses = 1) {
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))), b => b.toString(16).padStart(2, '0')).join('')
  await db.prepare('INSERT INTO invites (id, code_hash, max_uses, created_at) VALUES (?, ?, ?, ?)').bind(`i-${code}`, hash, uses, new Date().toISOString()).run()
}

/** Wait for the next email to an address and return its code. */
async function codeFor(mail, email, after = 0) {
  for (let i = 0; i < 100; i++) {
    const message = mail.slice(after).find(item => item.to.includes(email))
    if (message) return message.text.match(/\b(\d{6})\b/)[1]
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error(`no email to ${email}`)
}

async function signIn(env, email, inviteCode) {
  const before = env.mail.length
  assert.equal((await env.call('POST', '/v1/auth/code', { body: { email, invite: inviteCode } })).status, 202)
  const code = await codeFor(env.mail, email, before)
  const verified = await env.call('POST', '/v1/auth/verify', { body: { email, code, device: 'Test Mac' } })
  assert.equal(verified.status, 200)
  return verified.body.token
}

const record = (code = 'ABC234', startedAt = '2026-12-01T14:30:05.123Z') => ({
  version: 1, code, title: 'trees', startedAt, endedAt: '2026-12-01T15:20:00.000Z', participants: 2,
  polls: [{ slide: 1, slideId: 's-quiz', question: 'Q', options: [{ key: 'A', text: 'x' }], answer: ['A'], counts: { A: 2 }, votes: [], openedAt: startedAt, closedAt: startedAt }],
  signals: [{ kind: 'lost', slide: 1, slideId: 's-quiz', participant: 'p1', at: startedAt }],
  deck: { file: 'trees.md', sha256: 'a'.repeat(64), slides: [{ index: 0, id: 's-intro', title: 'Trees' }] },
})

test('an invited teacher signs in with an emailed code; the code works once', async () => {
  const env = await start()
  try {
    await invite(env.db, 'ALPHA-1234')
    const sent = await env.call('POST', '/v1/auth/code', { body: { email: ' Teacher@Example.edu ', invite: 'alpha-1234', language: 'zh-CN' } })
    assert.equal(sent.status, 202)
    const code = await codeFor(env.mail, 'teacher@example.edu')
    assert.equal(env.mail[0].from, 'Marpora <login@marpora.com>')
    assert.match(env.mail[0].subject, /^Marpora 登录验证码：\d{6}$/)
    assert.ok(env.mail[0].html.includes(code))

    const verified = await env.call('POST', '/v1/auth/verify', { body: { email: 'teacher@example.edu', code, device: 'MacBook · Marpora' } })
    assert.equal(verified.status, 200)
    assert.equal(verified.body.email, 'teacher@example.edu')
    assert.match(verified.body.token, /^[A-Za-z0-9_-]{43}$/)
    const again = await env.call('POST', '/v1/auth/verify', { body: { email: 'teacher@example.edu', code } })
    assert.deepEqual([again.status, again.body], [400, { error: 'invalid_code' }])

    const me = await env.call('GET', '/v1/me', { token: verified.body.token })
    assert.equal(me.status, 200)
    assert.equal(me.body.email, 'teacher@example.edu')
    assert.deepEqual(me.body.devices.map(device => [device.name, device.current]), [['MacBook · Marpora', true]])
    const stored = await env.db.prepare('SELECT token_hash FROM tokens').first()
    assert.notEqual(stored.token_hash, verified.body.token)
    assert.equal((await env.db.prepare('SELECT uses FROM invites').first()).uses, 1)

    // A registered teacher no longer needs the invite.
    const token = await signIn(env, 'teacher@example.edu')
    assert.equal((await env.call('GET', '/v1/me', { token })).body.devices.length, 2)
  } finally { await env.mf.dispose() }
})

test('unknown addresses, bad invites and used invites get the same answer and no email', async () => {
  const env = await start()
  try {
    await invite(env.db, 'ONCE-0001')
    await signIn(env, 'first@example.edu', 'ONCE-0001')
    const sentBefore = env.mail.length
    for (const body of [{ email: 'nobody@example.edu' }, { email: 'nobody@example.edu', invite: 'WRONG-0000' }, { email: 'second@example.edu', invite: 'ONCE-0001' }]) {
      const response = await env.call('POST', '/v1/auth/code', { body })
      assert.deepEqual([response.status, response.body], [202, { ok: true }])
    }
    await new Promise(resolve => setTimeout(resolve, 100))
    assert.equal(env.mail.length, sentBefore)
    assert.equal((await env.call('POST', '/v1/auth/verify', { body: { email: 'nobody@example.edu', code: '123456' } })).status, 400)
    assert.equal((await env.call('POST', '/v1/auth/code', { body: { email: 'not an address' } })).status, 400)
  } finally { await env.mf.dispose() }
})

test('codes allow five attempts and requests are limited per address', async () => {
  const env = await start()
  try {
    await invite(env.db, 'MANY-0001', 5)
    await env.call('POST', '/v1/auth/code', { body: { email: 'guess@example.edu', invite: 'MANY-0001' } })
    const code = await codeFor(env.mail, 'guess@example.edu')
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) assert.equal((await env.call('POST', '/v1/auth/verify', { body: { email: 'guess@example.edu', code: wrong } })).status, 400)
    assert.equal((await env.call('POST', '/v1/auth/verify', { body: { email: 'guess@example.edu', code } })).status, 400, 'the right code is refused after five misses')

    // Two more requests fit in ten minutes; the fourth is refused, registered or not.
    assert.equal((await env.call('POST', '/v1/auth/code', { body: { email: 'guess@example.edu', invite: 'MANY-0001' } })).status, 202)
    assert.equal((await env.call('POST', '/v1/auth/code', { body: { email: 'guess@example.edu', invite: 'MANY-0001' } })).status, 202)
    assert.equal((await env.call('POST', '/v1/auth/code', { body: { email: 'guess@example.edu', invite: 'MANY-0001' } })).status, 429)
    for (let i = 0; i < 3; i++) await env.call('POST', '/v1/auth/code', { body: { email: 'stranger@example.edu' } })
    assert.equal((await env.call('POST', '/v1/auth/code', { body: { email: 'stranger@example.edu' } })).status, 429)
  } finally { await env.mf.dispose() }
})

test('the signal-kind migration counts feedback in records stored before it', async () => {
  const env = await start({ upTo: 1 })
  try {
    await env.db.prepare("INSERT INTO users (id, email, created_at) VALUES ('u-1', 'old@example.edu', '2026-12-01T00:00:00.000Z')").run()
    const body = JSON.stringify({ ...record(), signals: [{ kind: 'lost' }, { kind: 'lost' }, { kind: 'fast' }] })
    await env.db.prepare(`INSERT INTO records (user_id, id, started_at, ended_at, participants, polls, signals, body, uploaded_at)
      VALUES ('u-1', 'ABC234-20261201-143005Z', '2026-12-01T14:30:05.123Z', '2026-12-01T15:20:00.000Z', 2, 1, 3, ?, '2026-12-01T16:00:00.000Z')`).bind(body).run()
    await env.migrate()
    assert.deepEqual(await env.db.prepare('SELECT lost, fast FROM records').first(), { lost: 2, fast: 1 })
  } finally { await env.mf.dispose() }
})

test('records upload idempotently into courses and stay private to their owner', async () => {
  const env = await start()
  try {
    await invite(env.db, 'TEAM-0001', 2)
    const token = await signIn(env, 'a@example.edu', 'TEAM-0001')
    const other = await signIn(env, 'b@example.edu', 'TEAM-0001')
    assert.equal((await env.call('GET', '/v1/courses')).status, 401)

    const course = await env.call('POST', '/v1/courses', { token, body: { name: '  CS 461 ' } })
    assert.equal(course.status, 201)
    assert.match(course.body.id, /^c-[a-z0-9]{16}$/)
    assert.equal(course.body.name, 'CS 461')

    const id = 'ABC234-20261201-143005Z'
    const put = await env.call('PUT', `/v1/records/${id}`, { token, body: { course: course.body.id, record: record() } })
    assert.equal(put.status, 200)
    assert.deepEqual([put.body.participants, put.body.polls, put.body.signals, put.body.deckFile], [2, 1, 1, 'trees.md'])
    assert.equal((await env.call('PUT', `/v1/records/${id}`, { token, body: { course: course.body.id, record: record() } })).status, 200)

    const list = await env.call('GET', `/v1/records?course=${course.body.id}`, { token })
    assert.deepEqual(list.body.records.map(item => item.id), [id])
    assert.equal(list.body.records[0].record, undefined, 'lists carry summaries only')
    assert.deepEqual([list.body.records[0].lost, list.body.records[0].fast], [1, 0])

    // Version 2 adds "I don't know" and the least-clear slide asked after each question.
    const v2 = { ...record('DEF567', '2026-12-02T09:00:00.000Z'), version: 2, polls: [{ ...record().polls[0], counts: { A: 1, '?': 1 }, unclear: { slides: [{ index: 0, id: 's-intro', title: 'Trees' }], votes: [{ participant: 'p1', slide: 0, at: '' }, { participant: 'p2', slide: null, at: '' }] } }] }
    const second = await env.call('PUT', '/v1/records/DEF567-20261202-090000Z', { token, body: { course: course.body.id, record: v2 } })
    assert.deepEqual([second.status, second.body.lost, second.body.fast], [200, 2, 0])
    assert.equal((await env.call('PUT', '/v1/records/DEF567-20261202-090000Z', { token, body: { record: { ...v2, version: 3 } } })).body.error, 'invalid_record')
    assert.equal((await env.call('DELETE', '/v1/records/DEF567-20261202-090000Z', { token })).status, 204)
    assert.equal((await env.call('GET', '/v1/courses', { token })).body.courses[0].records, 1)
    const full = await env.call('GET', `/v1/records/${id}`, { token })
    assert.deepEqual(full.body.record, record())

    assert.equal((await env.call('PUT', '/v1/records/XYZ999-20261201-143005Z', { token, body: { record: record() } })).body.error, 'record_id_mismatch')
    assert.equal((await env.call('PUT', `/v1/records/${id}`, { token, body: { course: 'c-0000000000000000', record: record() } })).body.error, 'unknown_course')
    assert.equal((await env.call('PUT', `/v1/records/${id}`, { token: other, body: { course: course.body.id, record: record() } })).body.error, 'unknown_course')
    assert.equal((await env.call('GET', `/v1/records/${id}`, { token: other })).status, 404)
    assert.deepEqual((await env.call('GET', '/v1/records', { token: other })).body.records, [])
    assert.equal((await env.call('PATCH', `/v1/courses/${course.body.id}`, { token: other, body: { name: 'mine' } })).status, 404)

    const archived = await env.call('PATCH', `/v1/courses/${course.body.id}`, { token, body: { archived: true } })
    assert.deepEqual([archived.body.archived, archived.body.name], [true, 'CS 461'])
    assert.equal((await env.call('DELETE', `/v1/records/${id}`, { token })).status, 204)
    assert.equal((await env.call('GET', `/v1/records/${id}`, { token })).status, 404)
  } finally { await env.mf.dispose() }
})

test('signing out, revoking devices and deleting the account', async () => {
  const env = await start()
  try {
    await invite(env.db, 'GONE-0001')
    const laptop = await signIn(env, 'leaving@example.edu', 'GONE-0001')
    const desktop = await signIn(env, 'leaving@example.edu')
    assert.equal((await env.call('POST', '/v1/auth/logout', { token: desktop })).status, 204)
    assert.equal((await env.call('GET', '/v1/me', { token: desktop })).status, 401)

    const third = await signIn(env, 'leaving@example.edu')
    const devices = (await env.call('GET', '/v1/me', { token: laptop })).body.devices
    const thirdDevice = devices.find(device => !device.current)
    assert.equal((await env.call('DELETE', `/v1/me/devices/${thirdDevice.id}`, { token: laptop })).status, 204)
    assert.equal((await env.call('GET', '/v1/me', { token: third })).status, 401)

    await env.call('PUT', '/v1/records/ABC234-20261201-143005Z', { token: laptop, body: { record: record() } })
    assert.equal((await env.call('DELETE', '/v1/me', { token: laptop, body: { code: '000000' } })).status, 400)
    // Three sign-ins used this address's ten-minute allowance; pretend it passed.
    await env.db.prepare('DELETE FROM code_sends').run()
    const before = env.mail.length
    await env.call('POST', '/v1/auth/code', { body: { email: 'leaving@example.edu' } })
    const code = await codeFor(env.mail, 'leaving@example.edu', before)
    assert.equal((await env.call('DELETE', '/v1/me', { token: laptop, body: { code } })).status, 204)
    assert.equal((await env.call('GET', '/v1/me', { token: laptop })).status, 401)
    for (const table of ['users', 'tokens', 'records', 'courses']) assert.equal((await env.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).n, 0, table)
  } finally { await env.mf.dispose() }
})

test('CORS admits only the desktop app origins', async () => {
  const env = await start()
  try {
    const allowed = await env.mf.dispatchFetch(`${origin}/v1/me`, { method: 'OPTIONS', headers: { origin: 'tauri://localhost', 'access-control-request-method': 'GET' } })
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'tauri://localhost')
    const other = await env.mf.dispatchFetch(`${origin}/v1/me`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })
    assert.equal(other.headers.get('access-control-allow-origin'), null)
    assert.equal(await (await env.mf.dispatchFetch(`${origin}/healthz`)).text(), 'ok')
  } finally { await env.mf.dispose() }
})

test('sign-in emails have matching text and HTML in both languages', () => {
  const en = loginCodeMessage('042917', 'en-US')
  assert.equal(en.subject, 'Your Marpora sign-in code: 042917')
  assert.match(en.text, /042917[\s\S]*10 minutes/)
  assert.ok(en.html.includes('042917'))
  assert.match(loginCodeMessage('042917', 'zh-TW').text, /10 分钟内有效/)
})
