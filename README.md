<p align="center"><img src="brand/mark.svg" width="88" alt="Marpora folded M"></p>
<h1 align="center">Marpora</h1>
<p align="center">Write locally. Present freely.</p>
<p align="center">A lightweight Markdown editor with live editing and Marp slides.<br>macOS, Windows and Linux. Built with Tauri, Svelte, TypeScript and CodeMirror.</p>
<p align="center"><a href="https://github.com/marpora/marpora/releases/latest">Download Marpora</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="#development">Development</a> · <a href="docs/architecture.md">Architecture</a> · <a href="brand/README.md">Brand assets</a></p>

![Folder workspace and document tabs](docs/screenshots/marpora-workspace.png)

Marpora is an early desktop prototype for writing Markdown and making presentations from the same plain-text files. It uses the system WebView and does **not bundle Chromium or Node.js**.

## Use in your browser

[Open Marpora Online](https://marpora.com/app/) to edit Markdown, preview slides and present without installing. Rendering and export run on your device; browser workspaces stay in local IndexedDB. Download Markdown or HTML to keep a copy. [Browser capabilities and privacy](docs/online.md).

## New in v0.6.0

v0.6.0 adds Windows x64 and Linux AppImage releases alongside Apple Silicon and Intel Mac installers. Installed releases check for signed updates; review, download, save all documents and install from Preferences. Older versions need a one-time manual upgrade. Download [v0.6.0](https://github.com/marpora/marpora/releases/tag/v0.6.0).

Compact editor chrome, Focus mode, workspaces, AI CLI, protected disk refresh and image/video support remain included. The CLI runs from the source checkout.

See the [AI workflow and CLI](docs/ai-workflow.md), [media guide](docs/media.md), [product direction](docs/product-direction.md) and [website deployment](website/README.md).

## What works

- **Live editing:** formatted headings, emphasis, links, lists and quotes. Click rendered code, tables or images to edit the original Markdown. Switch to source mode without losing selection or undo history.
- **Files and tabs:** open a folder, browse its nested Markdown / HTML / PDF files, and keep multiple documents open. Each Markdown tab retains its own text, undo history, selection and scroll position.
- **Offline template library:** four original seven-slide packs—Orbit (product launches), Chalk (teaching), Thesis (research) and Brief (business). Preview, create, apply, import and share portable theme packs; installed themes persist locally.
- **Dual-screen Presenter:** choose a projection display for fullscreen slides; the original window shows the current/next slide, private notes, a pauseable elapsed timer and resizable thumbnail navigation. Slides and fragments synchronize from either window.
- **Marp previews:** automatic `marp: true` detection, slide navigation, speaker notes, fragments, custom CSS themes and local KaTeX fonts.
- **HTML and PDF:** open exported Marp HTML as a script-free, read-only slide preview; read PDFs with page navigation and zoom. Export standalone HTML or PDF without changing the Markdown buffer.
- **English and Chinese:** English by default. Light, dark or system appearance; system, blue, teal, rose or amber accents.
- **Local documents:** UTF-8 BOM and LF/CRLF preservation, atomic disk saves, external-change checks, close warnings and recovery of multiple unsaved drafts.

Marp front matter, slide separators, comments and custom directives stay in the original source. Live editing never round-trips a rendered DOM or a rich-text AST back into Markdown.

## Try it

Choose **Templates** to browse the four included packs. **Create presentation** opens an unsaved deck; **Apply theme** changes only the Markdown theme field in one undoable edit. **Import theme or pack** accepts CSS or a self-contained `.marpora.json` file, and **Download pack** shares a copy. See the [template guide](templates/README.md) and [hosting/marketplace plan](docs/template-platform.md).

Open a Markdown file with **Open**, or choose **Open folder** to browse a workspace. Markdown opens in live editing; a Marp deck opens with a slide preview. The sidebar can be hidden while you write. Use **Export → HTML / PDF** for a copy of the current buffer, including unsaved edits. Exporting does not save the original document.

The [UIC fixture](examples/uic/example.md) exercises ten slides, custom layouts, comments, fragments, code, tables and notes. Open it through the same file picker as any other document. It is a compatibility fixture, not a dedicated product action. The MIT-licensed theme and known extension are attributed in [examples/uic](examples/uic); Marpora does not execute arbitrary external Marp JavaScript engines.

### Present on two screens

Open a Marp Markdown deck or exported Marp HTML, then choose **Present → Audience display → Start presentation**. Connect a projector for a fullscreen audience window; the original window becomes the presenter console. **Show audience** brings the projection window to the front. **Windowed rehearsal** works on one display. Browser development supports a separate rehearsal pop-up; display selection is available in the desktop app.

Use arrow keys, Page Up/Down or Space in either window to navigate slides and reveal fragments. Home/End jumps to the first/last slide; Esc ends the presentation. Click a thumbnail to jump to that slide with its fragments reset. The timer starts when the audience deck is ready, and supports Pause/Resume and Reset. Drag the column, notes or thumbnail dividers to resize; double-click to reset. Notes stay in the presenter window, including notes recovered from standard Marp HTML exports.

Presenting freezes the current rendered buffer, including unsaved edits, without saving or rewriting the source. Closing the audience window returns to editing. A disconnected or changed projection display ends the session so it can be restarted on an available display.

![Dual-screen presenter console](docs/screenshots/presenter.png)

### Preview and export details

| Feature | Implementation |
| --- | --- |
| Markdown / Marp preview | Sanitized HTML in an iframe with authored scripts disabled |
| Dual-screen Presenter | Two system WebViews; a revisioned presentation session; no browser runtime or local server |
| Existing HTML | Read-only; Marp SVG slides are recognized, other HTML is shown as a document |
| PDF preview | PDF.js, loaded only when a PDF is opened; CMaps, fonts and decoding assets are local |
| Standalone HTML export | Embedded images, CSS resources and math fonts; app-owned keyboard navigation; printable slides |
| macOS slide PDF export | A small Swift helper linked to system WebKit and PDFKit; no additional browser installation required |
| Windows / Linux PDF export | Reuses an installed Chrome, Edge or Chromium at supported standard paths; no browser download or bundled runtime |
| Browser development mode | File/folder upload and downloads; PDF export uses the browser print dialog |

Ordinary document PDF export reuses an installed Chrome/Edge/Chromium on all platforms. Marp decks use native macOS export without that dependency.

When a local document needs `../images/...`, open its containing project folder so access stays within that granted folder. Opening a single file grants resources only inside its own directory. Missing export resources stop the export with an error instead of silently producing an incomplete deck. Remote resources require network access when fetched; embedded exports can then be used offline.

## Development

Requires Node.js 24+, stable Rust and the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/). macOS builds also require the Xcode Swift compiler and macOS SDK.

```sh
npm ci
npm run desktop
```

For browser development, run `npm run dev` and visit `http://127.0.0.1:1420`. Browser folder access is session-only; draft recovery restores text, not filesystem permissions.

```sh
npm run check
npm test
npm run test:e2e
# Optional Chromium + WebKit interaction regressions (install WebKit first):
# npx playwright install webkit
npm run test:interaction
cargo test --manifest-path src-tauri/Cargo.toml --locked
npm run desktop:build -- --bundles app,dmg
```

Playwright uses an installed Chrome on macOS. Elsewhere, run `npx playwright install chromium` for **development tests only**. That browser is not included in the application. PDF.js preview resources are copied by the `predev` / `prebuild` scripts. The pinned CodeMirror view version preserves verified mixed line-height behavior; upgrades should run the complete live-editing suite.

## Shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Live / source | ⌘ / | Ctrl / |
| New / Open | ⌘ N / ⌘ O | Ctrl N / Ctrl O |
| Open folder | ⌘ Shift O | Ctrl Shift O |
| Save / Save as | ⌘ S / ⌘ Shift S | Ctrl S / Ctrl Shift S |
| Close tab | ⌘ W | Ctrl W |
| Next / previous tab | Ctrl Tab / Ctrl Shift Tab | Ctrl Tab / Ctrl Shift Tab |
| Find / Replace | ⌘ F | Ctrl F |
| Preview navigation | Click the preview, then arrow keys; Home / End | Click the preview, then arrow keys; Home / End |
| Presentation | Arrow keys / Space; Esc to exit | Arrow keys / Space; Esc to exit |

## Status and distribution

The [packaging workflow](.github/workflows/packages.yml) builds macOS Apple Silicon/Intel DMGs, a Windows x64 per-user NSIS installer and a Linux x64 AppImage on native runners. Each target runs the shared tests, signs its update package and launches the shipped app. Main/manual build artifacts are retained for three days; successful version tags publish persistent GitHub Releases with all installers, signatures, update metadata and SHA-256 checksums. See [release instructions](docs/releasing.md) and [update architecture](docs/updates.md).

macOS packages use ad-hoc signatures without Apple notarization. Windows packages do not have a paid publisher certificate. Physical projectors, mixed-DPI displays and uncommon Linux distributions still require manual compatibility testing.

Complex blocks use source editing rather than rich table-cell operations. Arbitrary Marp plugins, editing PDFs/HTML, Finder file associations, an online theme store and OS filesystem watching are not implemented. Active Markdown files are checked by lightweight metadata polling and on focus. Large-document performance has not been benchmarked; Marp rendering still runs on the UI thread. HTML scripts are intentionally disabled in previews, so third-party JavaScript features are not reproduced. PDF.js renders a canvas, without text selection or a search layer yet.

The project has no telemetry or cloud sync. Automatic update checks fetch only GitHub release metadata and can be disabled. Referenced remote images and theme resources can still make network requests. Optional draft recovery uses local WebView storage and does not replace saving to disk.

## Project

The application and product website source stay in **[marpora/marpora](https://github.com/marpora/marpora)**. The static bilingual site lives in `website/` and targets Cloudflare Workers Static Assets at [marpora.com](https://marpora.com). A separate `marpora/themes` repository remains a possible future destination. See the [repository plan](docs/github/repository-plan.md).

Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Marpora is available under the [MIT license](LICENSE). It is an independent project and is not affiliated with Typora or the Marp team.

## Desktop updates

Download macOS (Apple Silicon / Intel), Windows x64 or Linux AppImage from [GitHub Releases](https://github.com/marpora/marpora/releases/latest). Since v0.6.0, installed releases check for signed updates automatically; choose **Preferences → Check for updates** to check manually. Review, download, then save all documents and install. See [update and release details](docs/updates.md). Older versions require a one-time manual installation.
