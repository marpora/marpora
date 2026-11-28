import assert from 'node:assert/strict'
import { releasePlatforms } from '../../scripts/platforms.mjs'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const { version } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
const root = fileURLToPath(new URL('../dist/', import.meta.url))
for (const [path, language] of [['index.html', 'en'], ['zh/index.html', 'zh-CN']]) {
  const html = await readFile(join(root, path), 'utf8')
  assert.ok(html.includes(`<html lang="${language}">`))
  assert.ok(html.includes('rel="canonical"')); assert.ok(html.includes('hreflang="x-default"'))
  assert.equal((html.match(/<h1>/g) || []).length, 1)
  for (const match of html.matchAll(/(?:src|href)="(\/[^"#]*)"/g)) {
    const item = join(root, match[1].split('?')[0]); assert.ok((await stat(item)).isFile() || (await stat(item)).isDirectory(), match[1])
  }
  for (const asset of [...releasePlatforms(version).map(p => p.installer), 'SHA256SUMS.txt']) assert.ok(html.includes(`https://github.com/marpora/marpora/releases/download/v${version}/${asset}`), asset)
  assert.ok(html.includes(`https://github.com/marpora/marpora/releases/tag/v${version}`))
  assert.ok(!html.includes('in development') && !html.includes('正在开发中'))
  assert.ok(!html.includes('https://fonts.')); assert.ok(!html.includes('gtag'))
}
console.log('Both languages, metadata, local assets and navigation targets checked.')

const app = await readFile(join(root, 'app/index.html'), 'utf8')
for (const match of app.matchAll(/(?:src|href)="(\/app\/[^"?]*)"/g)) assert.ok((await stat(join(root,match[1]))).isFile(),match[1])
assert.ok(app.includes('/app/assets/'))
const headers = await readFile(join(root,'_headers'),'utf8')
assert.ok(headers.includes('/app/*\n  ! Content-Security-Policy'))
assert.ok(headers.includes("worker-src 'self' blob:"))
console.log('Online app is built under /app/ with its own static security headers.')
