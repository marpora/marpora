// Run the cloud service locally:
//   npm run dev     → http://127.0.0.1:8788
// Sign-in codes are printed here instead of emailed. The invite DEV-INVITE
// always works. Data persists in .cloudflare/dev-state between runs.
// For automated tests: MARPORA_DEV_MEMORY=1 keeps nothing on disk,
// MARPORA_DEV_TOKEN signs in dev@example.test with that token, and
// MARPORA_DEV_ORIGINS (comma-separated) admits extra editor origins.
import { fileURLToPath } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { migrations } from './sql.mjs'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const port = Number(process.env.PORT) || 8788
const host = process.env.HOST || '127.0.0.1'
const mf = new Miniflare(convertV4MiniflareOptions({
  host,
  port,
  modulesRoot: root,
  modules: [{ type: 'ESModule', path: `${root}index.js` }, { type: 'ESModule', path: `${root}email.js` }],
  compatibilityDate: '2026-09-30',
  d1Databases: ['DB'],
  ...(process.env.MARPORA_DEV_MEMORY === '1' ? {} : { d1Persist: fileURLToPath(new URL('../.cloudflare/dev-state', import.meta.url)) }),
  ratelimits: { LIMITER: { namespace_id: '1001', simple: { limit: 100, period: 60 } } },
  bindings: { CODE_SECRET: 'local-development-only', DEV_LOG_CODES: '1', DEV_ORIGINS: process.env.MARPORA_DEV_ORIGINS || '' },
}))
const url = await mf.ready
const db = await mf.getD1Database('DB')
// The state persists between runs, so a column added earlier is not an error.
for (const statement of migrations()) await db.prepare(statement).run().catch(error => { if (!/duplicate column/i.test(String(error))) throw error })
const sha256 = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join('')
const hash = await sha256('DEV-INVITE')
await db.prepare('INSERT INTO invites (id, code_hash, note, max_uses, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING').bind('i-dev', hash, 'local development', 1_000_000, new Date().toISOString()).run()
const token = process.env.MARPORA_DEV_TOKEN
if (token) {
  const now = new Date(), later = new Date(now.getTime() + 90 * 86_400_000)
  await db.prepare("INSERT INTO users (id, email, created_at) VALUES ('u-dev', 'dev@example.test', ?) ON CONFLICT(id) DO NOTHING").bind(now.toISOString()).run()
  await db.prepare("INSERT INTO tokens (id, user_id, token_hash, device, created_at, last_used_at, expires_at) VALUES ('d-dev', 'u-dev', ?, 'Test · Marpora', ?, ?, ?) ON CONFLICT(id) DO UPDATE SET token_hash = excluded.token_hash")
    .bind(await sha256(token), now.toISOString(), now.toISOString(), later.toISOString()).run()
}
console.log(`Marpora Cloud running at ${url.href} (invite: DEV-INVITE; Ctrl+C to stop)`)
const stop = async () => { await mf.dispose(); process.exit(0) }
process.on('SIGINT', stop); process.on('SIGTERM', stop)
