# Marpora Online

The browser app lives at `https://marpora.com/app/`; `?lang=zh` selects Chinese. Language selection uses an explicit `lang` entry first, then a valid saved browser preference, then the first supported browser language (including region variants), with English as the fallback. A stored Spanish choice affects only that browser profile. The same Svelte editor, Marp renderer, themes, media tools, exports and presenter are used by the desktop app. A `web` Vite build enables browser-specific onboarding and persistence; it is not a second editor implementation.

## Cost and data boundary

Cloudflare serves static HTML, JavaScript, fonts, images and PDF assets. There is no Worker handler, SSR, database, object storage, document upload endpoint, AI API, Browser Rendering service or server-side conversion. CPU/memory for editing, Markdown rendering, presentation and export belong to the visitor's browser. Browser PDF export opens a local print window; users choose Print / Save as PDF.

Under [Cloudflare's current Static Assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), static asset requests are free and unlimited, with no additional asset-storage charge. Domain renewal remains an existing fixed cost. Future server-side features need a separate cost decision; do not add service bindings or a Worker handler to this deployment. The build rejects runtime/service configuration and assets larger than 25 MiB.

Markdown workspaces (including pasted images embedded in Markdown) are saved to IndexedDB on that device. Downloads are copies and do not delete the browser workspace. An exclusive browser Web Lock allows only one editor tab to autosave that workspace; other tabs can edit/download with a visible autosave-paused notice. Closing the original editor and reloading grants ownership. Unsupported/blocked storage never overwrites the saved workspace. The app warns if browser storage is blocked, full or otherwise unavailable. Private browsing, clearing site data, browser eviction and device loss can remove work: download Markdown or standalone HTML for a lasting copy. PDF/HTML viewer tabs are not restored. Folder selection is read-only and session-scoped; reselect folders after reload to resolve linked local assets. There is no account, cross-device sync or hosted sharing link. User-authored remote media can still connect directly to its host; export depends on that host allowing browser fetches.

## Presentation annotations

The pen, highlighter and eraser overlay the current slide in both presenter and audience windows. Normalized slide coordinates preserve alignment across aspect ratios, window sizes and displays. The browser uses the existing session BroadcastChannel; desktop windows use validated native presentation commands and events. Revisions are tracked per slide so stale updates cannot replace newer ink. The host retains ink only in memory until the session ends; it is never added to Markdown or browser workspace storage. If any slide still has ink when the presentation ends, the editor offers to save an annotated copy (`<name>-annotated.pdf` or `.html`) built by the normal export with the strokes drawn as vector paths into each slide; choosing Don't save discards it. Audience snapshots contain no speaker notes.

Drawing tools are collapsed behind a pen button in the bottom-left corner of the slide; opening it or pressing P/H/E selects a tool, and closing it returns to Pointer. With Pointer active, a left click on the slide advances and a right click goes back (decks with video keep clicks for media controls). P/H/E/V select tools, and Escape returns an active drawing tool to Pointer before another Escape ends the presentation; Escape does not dismiss the save-ink prompt. The audience corner also toggles fullscreen, with a nonfatal message if the browser denies the request.

## Build, test, deploy

```sh
npm ci
npm ci --prefix website --ignore-scripts
npm run check
npm --prefix website run build:cloudflare
npm run test:web
npm --prefix website run deploy -- --dry-run
npm --prefix website run deploy
```

`npm run build:web` builds `dist-web/` with base `/app/`. The website build copies it into `website/dist/app/`; the existing assets-only Cloudflare build output combines it with the marketing pages. No SPA fallback is enabled at the site root: `/app/` and its audience query strings load the editor while missing marketing paths remain 404s. All nine language landing pages link to the browser editor and retain all desktop downloads.

`playwright.web.config.ts` exercises the production build under the real `/app/` subpath, with Cloudflare-equivalent headers, on Chromium and WebKit. It checks editing, live slides, browser workspace recovery after download, blocked storage, audience privacy/navigation, standalone HTML, PDF viewing/local print and phone layout. The website CI installs both sets of npm dependencies and runs these tests. The static preview server reproduces ordered `_headers` detach semantics, so a duplicate restrictive site CSP cannot silently break the app.

Browser security headers are scoped to `/app/*`; they allow local workers, inline styles and authored image/media sources while keeping scripts external and previews sandboxed. The marketing site's stricter policy remains separate. PDF print output omits navigation scripts because it inherits the app's CSP. The print window is opened in the user gesture before async resource preparation, so Safari pop-up protection does not block normal exports.

The browser app does not currently claim full offline/PWA operation. Desktop releases remain independent of browser deployments; changing the website does not replace an already published installer.
