# Marp syntax in Marpora

## Directives

Global (front matter): `marp: true` (required), `theme`, `paginate`,
`header`, `footer`, `size: 16:9` or `4:3`, `math: false`, `headingDivider: 2`
(start a new slide at every heading of level ≤ 2, without `---`).

Per slide, in an HTML comment: `<!-- _class: name -->`, `<!-- _paginate: false -->`,
`<!-- _header: '' -->`, `<!-- _backgroundColor: #fff -->`. The leading `_`
applies to this slide only; without it the directive applies to this and
every following slide.

`<!-- slide-id: … -->` is Marpora's stable identity for the slide (see
SKILL.md). It renders nothing. `<!-- answer: C -->` marks the correct option of
a check question; it renders nothing and is not a speaker note.

Any other comment is a speaker note. Several comments on one slide become
several note paragraphs.

## Step-by-step reveal

- `* item` — each item of an asterisk list appears on its own click
  (`1)` ordered lists likewise). `-` lists appear all at once.
- `<pause>` on its own line, starting in column 0 — everything after it on the
  slide (up to the end of the enclosing `<div>`) appears on the next click.
  Each further `<pause>` is one more click. PDF and HTML exports show everything.

## Hiding and private lines

- `<!-- hide -->` anywhere in a slide removes it from preview, presentation,
  exports and page numbers, but keeps it in the file.
- A line starting with `%%` is removed before rendering (kept inside code
  fences). Use it for private reminders, never for content.

## Images and media

- `![Alt text](assets/figure.png)` inline; `![w:600](assets/figure.png)` sets width.
- `![bg](assets/photo.jpg)` full background; `![bg right:40%](…)` right panel;
  `![bg contain](…)`, `![bg fit](…)` change scaling.
- Video: `<video src="assets/demo.mp4" controls></video>`.
- Paths are relative to the deck; keep files inside the workspace folder.
  Remote URLs need network access when presenting.

## Math and code

KaTeX: `$a^2 + b^2 = c^2$` inline, `$$ … $$` display. Fenced code blocks
with a language get syntax highlighting; keep them to about 12 lines per slide
and highlight the one line that matters in the notes.

## What not to do

- Do not use `<script>`, `<iframe>`, forms or inline event handlers; Marpora
  strips them.
- Do not rely on raw HTML for layout when a theme class exists.
- Do not put a `---` inside a slide's text; it starts a new slide (inside code
  fences it is safe).
