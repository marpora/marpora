import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { content, locales } from '../content.mjs'
import { releasePlatforms } from '../../scripts/platforms.mjs'
const root = fileURLToPath(new URL('../', import.meta.url)), repo = resolve(root, '..'), out = join(root, 'dist')
await rm(out, { recursive: true, force: true })
for (const loc of locales) if (loc.path !== '/') await mkdir(join(out, loc.path.slice(1)), { recursive: true })
await cp(join(root, 'public'), out, { recursive: true })
await cp(join(repo, 'brand/mark.svg'), join(out, 'assets/mark.svg'))
for (const [from, to] of [['docs/screenshots/ai-workspace-detail.png', 'workspace.png'], ['docs/screenshots/presenter.png', 'presenter.png']]) await cp(join(repo, from), join(out, 'assets', to))
for (const pack of ['orbit', 'chalk', 'thesis', 'brief']) await cp(join(repo, 'templates', pack, 'cover.png'), join(out, 'assets', `${pack}.png`))
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const { version } = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'))
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Website downloads require a stable application version')
const release = `https://github.com/marpora/marpora/releases/tag/v${version}`
const assetBase = `https://github.com/marpora/marpora/releases/download/v${version}`
const downloads = releasePlatforms(version)
const checksum = `${assetBase}/SHA256SUMS.txt`
const alternates = locales.map(loc => `<link rel="alternate" hreflang="${loc.lang}" href="https://marpora.com${loc.path}">`).join('') + '<link rel="alternate" hreflang="x-default" href="https://marpora.com/">'

function render(c, loc) {
  const canonical = `https://marpora.com${loc.path}`
  const appUrl = `https://marpora.com/app/${loc.appQuery}`
  const languageMenu = `<details class="language-menu"><summary class="language-link" aria-label="${escape(c.languageLabel)}">${escape(loc.native)}</summary><ul class="language-list">${locales.map(item => `<li><a href="${item.path}" lang="${item.lang}"${item.code === loc.code ? ' aria-current="page"' : ''}>${escape(item.native)}</a></li>`).join('')}</ul></details>`
  return `<!doctype html>
<html lang="${c.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${escape(c.description)}"><meta name="theme-color" content="#F6F7FB"><title>${escape(c.title)}</title><link rel="canonical" href="${canonical}">${alternates}<meta property="og:type" content="website"><meta property="og:title" content="${escape(c.title)}"><meta property="og:description" content="${escape(c.description)}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="https://marpora.com/assets/workspace.png"><link rel="icon" type="image/svg+xml" href="/assets/mark.svg"><link rel="stylesheet" href="/style.css"></head>
<body><a class="skip-link" href="#main">${escape(c.skipToContent)}</a>
<header class="site-header container"><a href="${loc.path}" class="wordmark" aria-label="Marpora"><img src="/assets/mark.svg" width="32" height="32" alt="">Marpora</a><nav aria-label="${escape(c.mainNavigation)}"><a href="#workflow">${c.nav[0]}</a><a href="#templates">${c.nav[1]}</a><a href="${appUrl}">${c.online}</a><a href="#download">${c.nav[2]}</a><a href="https://github.com/marpora/marpora">GitHub</a>${languageMenu}</nav></header>
<main id="main"><section class="hero container"><div class="intro-grid"><h1>${c.headline}</h1><div class="intro-copy"><p>${c.lead}</p><div class="actions"><a class="button primary" href="${appUrl}">${c.tryOnline}</a><a class="button secondary" href="#download">${c.download}</a></div><p class="release-info">v${version} / ${c.platformSummary} <a href="${release}">${c.releaseNotes}</a></p></div></div><figure data-slot="hero" data-kind="product" data-alt="${escape(c.caption)}"><a href="/assets/workspace.png" aria-label="${escape(c.caption)}"><img src="/assets/workspace.png" alt="${escape(c.caption)}" width="1440" height="470" fetchpriority="high"></a><figcaption><span>${c.caption}</span><a class="text-link" href="/assets/workspace.png">${c.fullSize}</a></figcaption></figure></section>
<section class="online-section container"><h2>${c.onlineHeading}</h2><p>${c.onlineText}</p><a class="text-link" href="${appUrl}">${c.tryOnline} →</a></section>
<section id="workflow" class="workflow container"><div class="section-head"><h2>${c.workflow}</h2><p>${c.workflowLead}</p></div><div class="workflow-grid"><ol class="moments">${c.moments.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol><figure class="brief"><figcaption>${c.example}</figcaption><pre>${escape(c.brief)}</pre></figure></div></section>
<section id="templates" class="templates container"><div class="section-head split-head"><h2>${c.templates}</h2><div><p>${c.templatesLead}</p><a class="text-link" href="https://github.com/marpora/marpora/blob/main/templates/README.md">${c.templateLink}</a></div></div><div class="template-grid">${c.packs.map(([name, text]) => `<a class="template" href="https://github.com/marpora/marpora/tree/main/templates/${name.toLowerCase()}"><img src="/assets/${name.toLowerCase()}.png" alt="${escape(name)}" width="1280" height="720" loading="lazy"><h3>${name}</h3><p>${text}</p></a>`).join('')}</div></section>
<section class="ownership"><div class="container ownership-grid"><div><h2>${c.ownership}</h2><p class="lead">${c.ownershipLead}</p><p>${c.ownershipText}</p></div><pre class="folder-example">${escape(c.folder)}</pre></div></section>
<section class="faq container"><h2>${c.questions}</h2><div class="questions">${c.faq.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div></section>
<section id="download" class="download container"><div><h2>${c.close}</h2><p>${c.closeLead}</p><div class="platform-downloads">${downloads.map(p => `<a class="button secondary" href="${assetBase}/${p.installer}">${escape(p.label[loc.code] ?? p.label.en)}<span>${escape(c.requirements[p.kind])}</span></a>`).join('')}</div><p class="update-detail">${c.updateDetail}</p><div class="download-links"><a class="text-link" href="${release}">${c.releaseNotes} v${version}</a><a class="text-link" href="${checksum}">${c.checksums}</a></div></div><figure data-slot="presenter" data-kind="product" data-alt="${escape(c.presenterAlt)}"><a href="/assets/presenter.png"><img src="/assets/presenter.png" width="1440" height="960" alt="${escape(c.presenterAlt)}" loading="lazy"></a><figcaption><a class="text-link" href="/assets/presenter.png">${c.fullSize}</a></figcaption></figure></section></main>
<footer class="container site-footer"><div><a class="wordmark" href="${loc.path}"><img src="/assets/mark.svg" width="24" height="24" alt="">Marpora</a><p>${c.footer}</p></div><div class="footer-links"><a href="https://github.com/marpora/marpora#readme">${c.docs}</a><a href="https://github.com/marpora/marpora/issues">${c.issues}</a><a href="https://github.com/marpora/marpora/blob/main/LICENSE">MIT</a></div><p class="footer-note">${c.privacy}<br>${c.independence}</p></footer>
<script src="/slots.js" defer></script></body></html>`
}
for (const loc of locales) await writeFile(join(out, loc.path === '/' ? 'index.html' : `${loc.path.slice(1)}index.html`), render(content[loc.code], loc))
await writeFile(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://marpora.com/sitemap.xml\n')
await writeFile(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locales.map(loc => `<url><loc>https://marpora.com${loc.path}</loc></url>`).join('')}</urlset>`)
await writeFile(join(out, '404.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found — Marpora</title><link rel="stylesheet" href="/style.css"><main class="container error-page"><h1>Page not found.</h1><p><a href="/">Return to Marpora</a></p></main></html>')
console.log(`Built ${locales.length} language pages in ${out}`)
