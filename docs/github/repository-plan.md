# Repository and website plan

Keep **`marpora/marpora` as the application source**. Its existing URL, issue history, stars, release tags and package workflow remain stable. A product website does not need the short repository name.

| Repository | Purpose | Status |
| --- | --- | --- |
| `marpora/marpora` | Desktop source, issues, documentation, builds and releases | Existing |
| `marpora/.github` | Public organization profile at `profile/README.md`; shared community files when useful | Organization profile |
| `website/` in `marpora/marpora` | Bilingual static product website, downloads, screenshots and guides | Current source; Cloudflare Workers Static Assets |
| `marpora/themes` | Reusable Marp themes, example Markdown, assets, licenses and rendered previews | Proposed; not created in this change |

The website initially shares the application repository to keep copy, screenshots and features aligned. It can be extracted later and is hosted on Cloudflare Workers Static Assets and later use a custom domain without renaming the app repository. Public project documentation may use GitHub Pages, but a future commercial marketplace should use a host intended for that purpose. See [the template platform plan](../template-platform.md).

v0.4.0 starts the catalog in `templates/`, with one directory per template, a license, theme CSS, starter Markdown, rendered cover and compatibility metadata. The catalog build command produces portable packages with byte sizes and SHA-256. A separate website can consume this data later. Theme packs contain data only; they do not enable arbitrary engine JavaScript.

The current UIC sample remains an attributed regression fixture in the application alongside the new original packs. No UIC-specific top-level action is needed.

## GitHub copy

**Organization display name:** Marpora

**Organization / repository description:** A lightweight, local-first Markdown editor with live editing and Marp slides. macOS first.

**Tagline:** Write locally. Present freely.

**Topics:** markdown, markdown-editor, marp, slides, tauri, svelte, typescript, macos, cross-platform, local-first.

Use https://marpora.com as the organization website once the initial deployment has been verified. Download links continue to point to GitHub Releases. The avatar PNGs in `brand` are ready for the organization settings; the square image already contains space for GitHub's circular crop.

References: [GitHub organization profiles](https://docs.github.com/en/organizations/collaborating-with-groups-in-organizations/customizing-your-organizations-profile), [GitHub Pages repository naming](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages).
