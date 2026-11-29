import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, extname, sep } from 'node:path'
const root = fileURLToPath(new URL('../dist', import.meta.url))
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.ttf': 'font/ttf' }
// Mirror Cloudflare's static _redirects rules (exact paths and trailing /* splats).
const redirects = []
for (const line of (await readFile(resolve(root, '_redirects'), 'utf8').catch(() => '')).split(/\r?\n/)) {
  const [from, to, status] = line.trim().split(/\s+/)
  if (from && !from.startsWith('#') && to) redirects.push({ from, to, status: Number(status) || 302 })
}
// Mirror Cloudflare's ordered _headers rules, including detach, for production tests.
const rules = []
for (const line of (await readFile(resolve(root, '_headers'), 'utf8')).split(/\r?\n/)) {
  if (!line.trim() || line.trimStart().startsWith('#')) continue
  if (!/^\s/.test(line)) rules.push({ pattern: new RegExp('^'+line.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace('*','.*')+'$'), headers: [] })
  else rules.at(-1).headers.push(line.trim())
}
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    const redirect = redirects.find(r => r.from === url.pathname || (r.from.endsWith('/*') && url.pathname.startsWith(r.from.slice(0, -1))))
    if (redirect) { res.writeHead(redirect.status, { Location: redirect.to }); res.end(); return }
    let path = resolve(root, '.' + decodeURIComponent(url.pathname))
    if ((path !== root && !path.startsWith(root + sep)) || ['_headers','_redirects'].includes(path.split(sep).at(-1))) throw new Error('Outside public root')
    if ((await stat(path)).isDirectory()) {
      if (!url.pathname.endsWith('/')) { url.pathname += '/'; res.writeHead(301,{Location:url.pathname+url.search}); res.end(); return }
      path = resolve(path, 'index.html')
    }
    for (const rule of rules) if (rule.pattern.test(url.pathname)) for (const value of rule.headers) {
      if (value.startsWith('! ')) res.removeHeader(value.slice(2))
      else { const split=value.indexOf(':'); const key=value.slice(0,split), next=value.slice(split+1).trim(), previous=res.getHeader(key); res.setHeader(key, previous ? previous+', '+next : next) }
    }
    res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream')
    res.end(req.method === 'HEAD' ? undefined : await readFile(path))
  } catch { res.statusCode = 404; res.end('Not found') }
}).listen(4174, '127.0.0.1', () => console.log('Marpora website: http://127.0.0.1:4174'))
