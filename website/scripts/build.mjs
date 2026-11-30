import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { content, locales } from '../content.mjs'
import { platforms } from '../../scripts/platforms.mjs'
const root = fileURLToPath(new URL('../', import.meta.url)), repo = resolve(root, '..'), out = join(root, 'dist')
await rm(out, { recursive: true, force: true })
for (const loc of locales) if (loc.path !== '/') await mkdir(join(out, loc.path.slice(1)), { recursive: true })
await cp(join(root, 'public'), out, { recursive: true })
await cp(join(repo, 'brand/mark.svg'), join(out, 'assets/mark.svg'))
for (const [from, to] of [['docs/screenshots/ai-workspace-detail.png', 'workspace.png'], ['docs/screenshots/presenter.png', 'presenter.png']]) await cp(join(repo, from), join(out, 'assets', to))
const templateIds = JSON.parse(await readFile(join(repo, 'templates/builtins.json'), 'utf8'))
const packs = await Promise.all(templateIds.map(async id => ({ directory: id, ...JSON.parse(await readFile(join(repo, 'templates', id, 'manifest.json'), 'utf8')) })))
for (const pack of templateIds) await cp(join(repo, 'templates', pack, 'cover.png'), join(out, 'assets', `${pack}.png`))
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const release = 'https://github.com/marpora/marpora/releases/latest'
const downloads = platforms()
const checksum = `${release}/download/SHA256SUMS.txt`
const localized = (value, language) => value[language] ?? value.en
const alternates = locales.map(loc => `<link rel="alternate" hreflang="${loc.lang}" href="https://marpora.com${loc.path}">`).join('') + '<link rel="alternate" hreflang="x-default" href="https://marpora.com/">'

// Inline SVG icons (allowed by the site's CSP: no external requests, no style attributes).
const icons = {
  slides: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8M10 8.5v4l3.5-2z"/></svg>',
  tex: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 12.5h6M9 12.5l2.2 2.5L9 17.5h6"/></svg>',
  arrow: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>',
  download: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg>',
}
const galleryLabels = { en: ['Previous template', 'Next template'], zh: ['上一个模板', '下一个模板'], 'zh-TW': ['上一個範本', '下一個範本'], ja: ['前のテンプレート', '次のテンプレート'], de: ['Vorherige Vorlage', 'Nächste Vorlage'], ko: ['이전 템플릿', '다음 템플릿'], fr: ['Modèle précédent', 'Modèle suivant'], es: ['Plantilla anterior', 'Plantilla siguiente'], pt: ['Modelo anterior', 'Próximo modelo'] }
const texUrl = 'https://tex.marpora.com/'

function render(c, loc) {
  const canonical = `https://marpora.com${loc.path}`
  const appUrl = `https://marpora.com/app/${loc.appQuery}`
  const languageMenu = `<details class="language-menu"><summary class="language-link" aria-label="${escape(c.languageLabel)}">${escape(loc.native)}</summary><ul class="language-list">${locales.map(item => `<li><a href="${item.path}" lang="${item.lang}"${item.code === loc.code ? ' aria-current="page"' : ''}>${escape(item.native)}</a></li>`).join('')}</ul></details>`
  const product = (kind, name, text, note, href, cta, extra = '') => `<article class="product product-${kind}"><div class="product-head"><span class="product-icon">${icons[kind]}</span><h3>${name}</h3>${kind === 'tex' ? `<span class="badge">${escape(c.newBadge)}</span>` : ''}</div><p>${text}</p><p class="product-note">${note}</p><div class="product-actions"><a class="button ${kind === 'slides' ? 'primary' : 'dark'} small" href="${href}">${cta}${icons.arrow}</a>${extra}</div></article>`
  return `<!doctype html>
<html lang="${c.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${escape(c.description)}"><meta name="theme-color" content="#F6F7FB" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#11141A" media="(prefers-color-scheme: dark)"><meta name="color-scheme" content="light dark"><title>${escape(c.title)}</title><link rel="canonical" href="${canonical}">${alternates}<meta property="og:type" content="website"><meta property="og:title" content="${escape(c.title)}"><meta property="og:description" content="${escape(c.description)}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="https://marpora.com/assets/workspace.png"><link rel="icon" type="image/svg+xml" href="/assets/mark.svg"><link rel="stylesheet" href="/style.css"></head>
<body><a class="skip-link" href="#main">${escape(c.skipToContent)}</a>
<header class="site-header"><div class="container header-inner"><a href="${loc.path}" class="wordmark" aria-label="Marpora"><img src="/assets/mark.svg" width="28" height="28" alt="">Marpora</a><nav aria-label="${escape(c.mainNavigation)}"><a href="#products">${c.products}</a><a href="#workflow">${c.nav[0]}</a><a href="#templates">${c.nav[1]}</a><a href="#download">${c.nav[2]}</a><a href="https://github.com/marpora/marpora">GitHub</a>${languageMenu}<a class="button primary small nav-cta" href="${appUrl}">${c.openApp}</a></nav></div></header>
<main id="main">
<section class="hero"><div class="container hero-inner">
<a class="hero-badge" href="${texUrl}"><span class="badge">${escape(c.newBadge)}</span><span>${c.heroBadge}</span>${icons.arrow}</a>
<h1>${c.headline}</h1><p class="hero-lead">${c.lead}</p>
<div class="actions"><a class="button primary large" href="${appUrl}">${c.tryOnline}${icons.arrow}</a><a class="button secondary large" href="#download">${icons.download}${c.downloadDesktop}</a></div>
<p class="release-info">${c.heroNote} · ${c.platformSummary} <a href="${release}">${c.releaseNotes}</a></p>
<figure class="window" data-slot="hero" data-kind="product" data-alt="${escape(c.caption)}"><div class="window-bar" aria-hidden="true"><span></span><span></span><span></span></div><a href="/assets/workspace.png" aria-label="${escape(c.caption)}"><img src="/assets/workspace.png" alt="${escape(c.caption)}" width="1440" height="470" fetchpriority="high"></a><figcaption data-keep><span>${c.caption}</span><a class="text-link" href="/assets/workspace.png">${c.fullSize}</a></figcaption></figure>
</div></section>
<section id="products" class="products container"><div class="section-head centered"><h2>${c.family}</h2><p>${c.familyLead}</p></div><div class="product-grid">${product('slides', c.slidesName, c.slidesText, c.slidesNote, appUrl, c.slidesCta, `<a class="text-link" href="#download">${c.slidesDesktop}</a>`)}${product('tex', c.texName, c.texText, c.texNote, texUrl, c.texCta, `<a class="text-link" href="https://github.com/marpora/tex">GitHub</a>`)}</div></section>
<section id="workflow" class="workflow container"><div class="section-head"><p class="eyebrow">${c.stepsLabel}</p><h2>${c.workflow}</h2><p>${c.workflowLead}</p></div><div class="workflow-grid"><ol class="moments">${c.moments.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol><figure class="brief code-card"><figcaption><span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>${c.example}</figcaption><pre>${escape(c.brief)}</pre></figure></div></section>
<section id="templates" class="templates container"><div class="section-head split-head"><h2>${escape(c.templates)}</h2><div><p>${c.templatesLead}</p><a class="text-link" href="https://github.com/marpora/marpora/blob/main/templates/README.md">${c.templateLink}</a></div></div><div class="template-controls" hidden><button type="button" data-gallery-previous aria-label="${escape(galleryLabels[loc.code][0])}" aria-controls="template-gallery">←</button><button type="button" data-gallery-next aria-label="${escape(galleryLabels[loc.code][1])}" aria-controls="template-gallery">→</button></div><div class="template-grid" id="template-gallery" tabindex="0" role="region" aria-label="${escape(c.nav[1])}">${packs.map(pack => `<a class="template" href="${appUrl}${loc.appQuery ? '&amp;' : '?'}template=${pack.directory}"><span class="template-media"><img src="/assets/${pack.directory}.png" alt="${escape(localized(pack.name, loc.code))}" width="1280" height="720" loading="lazy"></span><h3>${escape(localized(pack.name, loc.code))}</h3><p>${escape(localized(pack.description, loc.code))}</p></a>`).join('')}</div></section>
<section class="ownership"><div class="container ownership-grid"><div><h2>${c.ownership}</h2><p class="lead">${c.ownershipLead}</p><p>${c.ownershipText}</p></div><pre class="folder-example code-card">${escape(c.folder)}</pre></div></section>
<section class="faq container"><h2>${c.questions}</h2><div class="questions">${c.faq.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div></section>
<section id="download" class="download container"><div class="download-card"><div><h2>${c.close}</h2><p>${c.closeLead}</p><div class="platform-downloads">${downloads.map(p => `<a class="platform" href="${loc.path}download/${p.id}/">${icons.download}<span><strong>${escape(p.label[loc.code] ?? p.label.en)}</strong><small>${escape(c.requirements[p.kind])}</small></span></a>`).join('')}</div><p class="update-detail">${c.updateDetail}</p><div class="download-links"><a class="text-link" href="${release}">${c.releaseNotes}</a><a class="text-link" href="${checksum}">${c.checksums}</a><a class="text-link" href="${appUrl}">${c.tryOnline}</a></div></div><figure data-slot="presenter" data-kind="product" data-alt="${escape(c.presenterAlt)}"><a href="/assets/presenter.png"><img src="/assets/presenter.png" width="1440" height="960" alt="${escape(c.presenterAlt)}" loading="lazy"></a><figcaption data-keep><a class="text-link" href="/assets/presenter.png">${c.fullSize}</a></figcaption></figure></div></section></main>
<footer class="container site-footer"><div><a class="wordmark" href="${loc.path}"><img src="/assets/mark.svg" width="24" height="24" alt="">Marpora</a><p>${c.footer}</p></div><div class="footer-links"><a href="${appUrl}">${c.slidesName}</a><a href="${texUrl}">${c.texName}</a><a href="https://github.com/marpora/marpora#readme">${c.docs}</a><a href="https://github.com/marpora/marpora/issues">${c.issues}</a><a href="https://github.com/marpora/marpora/blob/main/LICENSE">MIT</a></div><p class="footer-note">${c.privacy}<br>${c.independence}</p></footer>
<script src="/gallery.js" defer></script><script src="/slots.js" defer></script></body></html>`
}
for (const loc of locales) for (const platform of downloads) {
  const c = content[loc.code]
  const directory = join(out, loc.path.slice(1), 'download', platform.id)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'index.html'), `<!doctype html><html lang="${loc.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(c.download)} — ${escape(platform.label.en)}</title><link rel="stylesheet" href="/style.css"><script src="/download.js" defer></script></head><body data-installer="${escape(platform.installer)}"><main class="container error-page"><h1>${escape(c.download)}</h1><p>${escape(platform.label[loc.code] ?? platform.label.en)}</p><p id="download-status" role="status"></p><p><a id="download-fallback" href="${release}">${escape(c.releaseNotes)} ↗</a></p><p><a href="${loc.path}#download">Marpora</a></p></main></body></html>`)
}
for (const loc of locales) await writeFile(join(out, loc.path === '/' ? 'index.html' : `${loc.path.slice(1)}index.html`), render(content[loc.code], loc))
await writeFile(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://marpora.com/sitemap.xml\n')
await writeFile(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locales.map(loc => `<url><loc>https://marpora.com${loc.path}</loc></url>`).join('')}</urlset>`)
await writeFile(join(out, '404.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found — Marpora</title><link rel="stylesheet" href="/style.css"><main class="container error-page"><h1>Page not found.</h1><p><a href="/">Return to Marpora</a></p></main></html>')
console.log(`Built ${locales.length} language pages in ${out}`)
