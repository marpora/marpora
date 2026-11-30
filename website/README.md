# Marpora website

Nine language pages, including English `/` and Simplified Chinese `/zh/`. Static HTML generated from `content.mjs`, using the product's actual screenshots and original template covers. No runtime framework, accounts, analytics, forms, database, Worker handler or paid binding. Site source stays in the application repository so screenshot and feature changes can be reviewed together.

The shared browser editor is served under `/app/` (`?lang=zh` for Chinese). It runs entirely on the visitor's device, with local IndexedDB workspaces and client-side export/presentation; no paid API or server-side document processing is configured. See [online app architecture, cost boundary and tests](../docs/online.md).

`/tex` permanently redirects to the separate [Marpora TeX](https://tex.marpora.com) app via `public/_redirects` (a static rule, no Worker code). The homepage introduces both products: Slides (`/app/`) and TeX.

## Local build

Requires Node.js 24+.

```sh
npm ci
npm ci --prefix website
npm --prefix website run build
npm --prefix website run check
npm --prefix website run preview
```

Preview: `http://127.0.0.1:4174`. Screenshots are copied from tracked application screenshots; `npx playwright test tests/e2e/ai-media.spec.ts` regenerates the editor captures. The hero is an unretouched crop of the actual editor and rendered deck. No placeholder testimonials, users or metrics.

## Cloudflare

The static assets-only Worker is `marpora-website`, configured in `cloudflare.config.ts`, for `marpora.com` and `www.marpora.com`. There is no application handler, resource provisioning or database. Build and deployment tooling is pinned together because the current cf release uses Build Output v0; `scripts/cloudflare-build.mjs` writes it using the matching official helpers. Do not add Wrangler configuration.

```sh
npm --prefix website run build:cloudflare
cd website
npx cf auth login
npm run deploy -- --dry-run
npm run deploy
```

`cf deploy --prebuilt --mode production` consumes the validated generated output. Changing source requires rebuilding before deploying. The account ID in configuration is public routing metadata, not a secret. Authentication stays in the CLI's own store; credentials are never written into source.

The website workflow builds/checks pull requests and main-branch website changes. A manual production deploy additionally requires a repository secret named `CLOUDFLARE_API_TOKEN` with appropriate Workers script/custom domain permissions. No persistent API token is created by this change. The initial site can be deployed locally with the owner's OAuth login.

Stable platform links such as `/download/darwin-aarch64/` resolve the latest published stable GitHub Release when opened. The download page reads the public GitHub API, selects the uploaded versioned installer from `release/platforms.json`, and starts the download. API errors, rate limits, missing assets or disabled JavaScript leave a working latest-release link. No token, backend, or website redeploy is needed for new releases. Release notes and checksums also follow `releases/latest`. Platform downloads come from the shared `release/platforms.json`: Apple Silicon and Intel DMGs, Windows x64 NSIS and Linux x64 AppImage, with release notes and SHA-256 checksums. The release pipeline publishes only after all four verified installers and signed updater assets are uploaded. The homepage and template catalog use `templates/builtins.json` and the localized pack manifests, shared with the editor; template cards open the corresponding editor preview without replacing existing drafts. The local CLI is documented as a source-checkout tool; it is not installed as a shell command by the DMG.

For a new language, add a content entry and update build output paths, canonical/alternate links, sitemap and language navigation; run checks for every locale.

[Cloudflare static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).
