import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, extname, sep } from 'node:path'
const root = fileURLToPath(new URL('../dist', import.meta.url))
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml' }
createServer(async (req, res) => {
  try {
    let path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname))
    if (path !== root && !path.startsWith(root + sep)) throw new Error('Outside root')
    if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html')
    res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream'); res.end(await readFile(path))
  } catch { res.statusCode = 404; res.end('Not found') }
}).listen(4174, '127.0.0.1', () => console.log('Marpora website: http://127.0.0.1:4174'))
