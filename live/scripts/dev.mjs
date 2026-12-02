// Run the live service locally for development and classroom rehearsal:
//   npm run dev            → http://127.0.0.1:8787
//   PORT=9000 HOST=0.0.0.0 npm run dev   (reachable from phones on the same Wi-Fi)
// Point the editor at it with VITE_MARPORA_LIVE_URL=http://127.0.0.1:8787 npm run dev.
import { fileURLToPath } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const port = Number(process.env.PORT) || 8787
const host = process.env.HOST || '127.0.0.1'
const mf = new Miniflare(convertV4MiniflareOptions({
  host,
  port,
  modulesRoot: root,
  modules: [{ type: 'ESModule', path: `${root}index.js` }, { type: 'ESModule', path: `${root}page.js` }],
  compatibilityDate: '2026-09-30',
  durableObjects: { SESSIONS: { className: 'LiveSession', useSQLite: true } },
}))
const url = await mf.ready
console.log(`Marpora Live running at ${url.href} (Ctrl+C to stop)`)
const stop = async () => { await mf.dispose(); process.exit(0) }
process.on('SIGINT', stop); process.on('SIGTERM', stop)
