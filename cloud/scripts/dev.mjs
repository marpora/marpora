// Run the cloud service locally:
//   npm run dev     → http://127.0.0.1:8788
// Sign-in codes are printed here instead of emailed. The invite DEV-INVITE
// always works. Data persists in .cloudflare/dev-state between runs.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { statements } from './sql.mjs'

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
  d1Persist: fileURLToPath(new URL('../.cloudflare/dev-state', import.meta.url)),
  ratelimits: { LIMITER: { namespace_id: '1001', simple: { limit: 100, period: 60 } } },
  bindings: { CODE_SECRET: 'local-development-only', DEV_LOG_CODES: '1' },
}))
const url = await mf.ready
const db = await mf.getD1Database('DB')
for (const statement of statements(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'))) await db.prepare(statement).run()
const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('DEV-INVITE'))), b => b.toString(16).padStart(2, '0')).join('')
await db.prepare('INSERT INTO invites (id, code_hash, note, max_uses, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING').bind('i-dev', hash, 'local development', 1_000_000, new Date().toISOString()).run()
console.log(`Marpora Cloud running at ${url.href} (invite: DEV-INVITE; Ctrl+C to stop)`)
const stop = async () => { await mf.dispose(); process.exit(0) }
process.on('SIGINT', stop); process.on('SIGTERM', stop)
