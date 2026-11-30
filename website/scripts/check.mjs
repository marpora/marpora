import assert from 'node:assert/strict'
import { platforms } from '../../scripts/platforms.mjs'
import { locales } from '../content.mjs'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const templateIds = JSON.parse(await readFile(new URL('../../templates/builtins.json', import.meta.url), 'utf8'))
const root = fileURLToPath(new URL('../dist/', import.meta.url))
for (const loc of locales) {
  const path = loc.path === '/' ? 'index.html' : `${loc.path.slice(1)}index.html`
  const html = await readFile(join(root, path), 'utf8')
  assert.ok(html.includes(`<html lang="${loc.lang}">`), `${path} lang`)
  assert.ok(html.includes(`href="https://marpora.com${loc.path}"`), `${path} canonical`)
  assert.ok(html.includes('hreflang="x-default"'), `${path} x-default`)
  for (const alt of locales) assert.ok(html.includes(`hreflang="${alt.lang}"`), `${path} hreflang ${alt.lang}`)
  assert.equal((html.match(/<h1>/g) || []).length, 1, `${path} h1`)
  for (const match of html.matchAll(/(?:src|href)="(\/[^"#]*)"/g)) {
    const item = join(root, match[1].split('?')[0]); assert.ok((await stat(item)).isFile() || (await stat(item)).isDirectory(), match[1])
  }
  for (const platform of platforms()) {
    const href = `${loc.path}download/${platform.id}/`
    assert.ok(html.includes(`href="${href}"`), `${path} stable download ${platform.id}`)
    const landing = await readFile(join(root, href, 'index.html'), 'utf8')
    assert.ok(landing.includes(`data-installer="${platform.installer}"`))
    assert.ok(landing.includes('https://github.com/marpora/marpora/releases/latest'))
  }
  assert.ok(html.includes('https://github.com/marpora/marpora/releases/latest/download/SHA256SUMS.txt'))
  assert.ok(!html.includes('/releases/download/v'), `${path} must not pin release downloads`)
  assert.equal((html.match(/class="template"/g) || []).length, templateIds.length)
  for (const id of templateIds) {
    assert.ok(html.includes(`template=${id}`), `${path} template ${id}`)
    assert.ok((await stat(join(root, 'assets', `${id}.png`))).isFile())
  }
  assert.ok(!html.includes('in development') && !html.includes('正在开发中'))
  assert.ok(!html.includes('https://fonts.')); assert.ok(!html.includes('gtag'))
}
console.log(`All ${locales.length} languages, metadata, local assets and navigation targets checked.`)

const app = await readFile(join(root, 'app/index.html'), 'utf8')
for (const match of app.matchAll(/(?:src|href)="(\/app\/[^"?]*)"/g)) assert.ok((await stat(join(root,match[1]))).isFile(),match[1])
assert.ok(app.includes('/app/assets/'))
const headers = await readFile(join(root,'_headers'),'utf8')
assert.ok(headers.includes('/app/*\n  ! Content-Security-Policy'))
assert.ok(headers.includes("worker-src 'self' blob:"))
console.log('Online app is built under /app/ with its own static security headers.')

const redirects = await readFile(join(root, '_redirects'), 'utf8')
for (const path of ['/tex', '/tex/', '/tex/*']) assert.ok(redirects.split('\n').some(line => line.startsWith(`${path} https://tex.marpora.com/ 301`)), `redirect ${path}`)
for (const loc of locales) {
  const html = await readFile(join(root, loc.path === '/' ? 'index.html' : `${loc.path.slice(1)}index.html`), 'utf8')
  assert.ok(html.includes('href="https://tex.marpora.com/"'), `${loc.path} links Marpora TeX`)
  assert.ok(html.indexOf('class="button primary large"') > 0 && html.indexOf('class="button primary large"') < html.indexOf('class="button secondary large"'), `${loc.path} browser CTA comes first`)
}
console.log('/tex redirects to tex.marpora.com and every language links the product family.')
