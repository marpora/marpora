# Work with AI, locally

Marpora's source of truth is a local Markdown file. Open the same folder in Marpora and in your AI coding tool. Ask the agent to write Marp Markdown, inspect the rendered slides, and revise the argument together. Marpora does not send documents to a model, manage API keys, or include a model subscription.

The **Work with AI** button explains this workflow inside the editor. A built-in chat and an MCP server are not included in this iteration.

## Start a workspace

Any local folder works; an Obsidian vault conversion or proprietary database is unnecessary. **Open folder** grants access, the sidebar creates Markdown files and Marp decks in its root, and recently opened folders can be reopened after restarting the desktop app. Existing directories need no initialization or generated instructions. Empty folders work on desktop; browser folder upload is read-only and session-only.

Use **New workspace file** in the sidebar for a named file on disk. The toolbar's **New** command continues to create an unsaved tab. New files never overwrite an existing name. The file tree refreshes every three seconds and preserves expanded directories.

Optional CLI initialization creates an `assets/` directory and a small `.marpora/workspace.json` descriptor. The editor also accepts folders without that descriptor.

```text
my-talk/
  deck.md
  research.md
  assets/
    diagram.png
```

## CLI

Requires the Marpora source checkout, `npm ci`, and Node.js 24+. The CLI is a development tool, not a shell command installed by the macOS DMG. Run from the checkout, or use an absolute path to `scripts/marpora.mjs`.

```sh
node scripts/marpora.mjs init /path/to/my-talk
node scripts/marpora.mjs templates
node scripts/marpora.mjs create deck.md --workspace /path/to/my-talk --template orbit
node scripts/marpora.mjs list --workspace /path/to/my-talk
node scripts/marpora.mjs read deck.md --workspace /path/to/my-talk
node scripts/marpora.mjs check deck.md --workspace /path/to/my-talk
node scripts/marpora.mjs ids deck.md --workspace /path/to/my-talk
```

Commands return JSON; errors go to stderr with a nonzero exit code. The workspace defaults to the current directory. Built-in template names are `orbit`, `chalk`, `thesis`, `brief`, `lecture`, `nordic` and `mono` (`templates` lists them). They use themes shipped in Marpora; an external Marp renderer must load the matching CSS from `templates/<name>/theme.css`.

To create a file, send UTF-8 Markdown on stdin:

```sh
node scripts/marpora.mjs write new-deck.md --workspace /path/to/my-talk --stdin < draft.md
```

To update an existing file, first `read` it, then provide its returned `sha256` as `--expected`. A stale or missing revision is rejected. There is no force-overwrite flag. Preserve the file's BOM and line endings in the supplied bytes if desired.

```sh
node scripts/marpora.mjs write deck.md --workspace /path/to/my-talk --stdin --expected SHA256_FROM_READ < revised.md
```

Writes use a sibling temporary file and atomic replacement. Cooperating CLI writers use an exclusive lock. A second content check detects ordinary concurrent changes, but this is optimistic local-file coordination rather than a filesystem transaction with arbitrary third-party applications. A terminated CLI may leave a `.marpora-lock` file; check that no CLI writer remains before removing that lock.

Paths must stay inside the selected workspace. Symlink files and paths resolving outside it are rejected. Document writes are limited to 16 MB. `check` parses YAML and renders the supported Marp syntax; it does not claim to validate layout, factual accuracy, every custom extension, or the existence of linked assets.

## Stable slide IDs

A slide's number changes whenever a slide is inserted or removed. Feedback, ink and AI revisions need to stay attached to the same slide, so each slide can carry an ID:

```md
---

<!-- slide-id: s-k3x9q2 -->
## Ownership moves
```

The comment renders nothing and never appears in presenter notes. The rendered `<section>` carries `data-slide-id`. IDs use letters, digits, `-` and `_` (at most 64 characters, starting with a letter or digit) and must be unique within a deck.

`check` reports each slide's ID and counts missing, invalid, duplicated or extra ones. `ids` fills the gaps: it adds an ID comment to each slide without one and replaces invalid or duplicated values (the first slide using an ID keeps it). Existing valid IDs are never changed, and an up-to-date deck is not rewritten. With `headingDivider`, the ID goes below the heading that starts the slide.

Rules for people and agents editing a deck:

- Never change an existing ID. Editing a slide's content keeps its ID.
- A new or copied slide gets a new ID; leave it out and run `ids`.
- When splitting a slide, the part that keeps the original point keeps the ID.
- Do not reuse the ID of a deleted slide.

Other Marp renderers (Marp CLI, the VS Code extension) do not know the directive and show it as a presenter note unless their engine registers it: `marp.customDirectives.local['slide-id'] = () => ({})`.

## Live classroom feedback

In the presenter console, **Start live session** shows a join code and QR code on the projected slide. Students answer check questions anonymously on their phones, with "I don't know" always offered; after the answer is revealed they can name the slide since the previous question that was least clear, and a "lost here" button covers the time in between. A slide whose list items start `A.`, `B.`, `C.` becomes a question; `<!-- answer: C -->` marks the correct option. When the session ends, `.marpora/sessions/<deck>-<time>.json` is written beside the deck with every answer and signal keyed by `slide-id`. If the saved deck has slides without an ID, the desktop app first offers to add them (it inserts the hidden comments and saves the file), so feedback stays attached to the right slide after later edits. An agent revising the deck can read those files to see where the audience struggled: the slides named least clear and the questions with many "I don't know" answers come first. See [live/README.md](../live/README.md) for the protocol, privacy and record format.

## Refresh and conflicts

The desktop editor checks the active saved Markdown document on focus and every three seconds. File size and modification time avoid rereading an unchanged file. A clean document reloads from disk while CodeMirror maps the cursor and preserves undo. Inactive documents are checked when activated or on the next interval.

When both the editor and disk changed, Marpora keeps the human's text. The notice offers **Load disk version**, **Save a copy** and **Keep editing**. Keeping edits does not authorize overwriting the external version: normal Save still checks the original content. Loading a disk version is undoable in the current editor session. This iteration has no visual diff or automatic merge.

## A useful generation brief

> Create a Marp Markdown deck for a 10-minute talk on [topic]. Use one idea per slide. Give a concrete example before each abstraction. State assumptions and uncertainties. Add speaker notes explaining why each claim follows. Use relative paths under assets/ for images. Finish with questions the audience should be able to answer. Keep references in the Markdown. Do not change unrelated files.

For follow-up edits, name the slide and reasoning problem: “Slide 3 introduces two concepts at once; split it, add a worked example, and explain the transition in the notes.”

## Why CLI before MCP

Local agents already read and write Markdown, so the CLI adds a small, reviewable contract: templates, validation, JSON results and conflict checks. It introduces no listener, credentials, subscription, or editor-specific document format. A future stdio MCP adapter can expose these same operations to clients without filesystem access. That adapter should retain explicit workspace boundaries and revision-checked writes.
