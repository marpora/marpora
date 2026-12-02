---
name: marpora-slides
description: Write and revise Marp Markdown slide decks for Marpora — lectures, class sessions, talks and research presentations — with speaker notes, check-for-understanding questions and stable slide IDs. Use whenever the user asks to create, draft, outline, split, tighten or revise slides/a deck/a presentation in Markdown or Marp, to turn notes or a paper into slides, to add speaker notes or in-class questions, or to work on a .md deck that has `marp: true`, even if they never mention Marpora.
---

# Marpora slides

Marpora decks are plain Markdown files rendered with Marp. The goal is not a
pretty deck but one an audience can follow: each slide makes one point, the
argument between slides is visible, and the speaker notes explain why each
claim follows. The deck is the shared source of truth between you, the
presenter and the people in the room, so keep it readable as text.

## 1. Get the brief first

Before writing, make sure you know (ask only for what you cannot infer):

- **Audience** and what they already know.
- **Goal:** what they should be able to *explain or do* afterwards. Write these
  as 2–4 questions the audience should be able to answer at the end.
- **Time:** about one content slide per minute; fewer for dense material.
- **Setting:** lecture, seminar, conference talk, business review. This picks
  the theme (see `references/themes.md`).

For a revision, also ask what went wrong if it is not stated: which slide,
what the audience misunderstood, what question came up.

## 2. Outline the argument, then write slides

Write the outline as a list of slide claims (full sentences, not topics) and
show it to the user before drafting a long deck. Good outlines:

- give a **concrete example before the abstraction**;
- introduce **one new idea per slide**, and make the transition explicit;
- place a **check-for-understanding question** after each hard idea
  (roughly every 10–15 minutes in a lecture), followed by an answer slide;
- end with the goal questions from the brief.

## 3. Marp in Marpora

Start from a built-in pack when one fits; `references/themes.md` lists each
theme's layout classes. Front matter:

```md
---
marp: true
theme: marpora-chalk
paginate: true
---
```

Slides are separated by `---` on its own line. Per-slide layout uses spot
directives: `<!-- _class: question -->`, `<!-- _paginate: false -->`.

Marpora understands these extras (details in `references/syntax.md`):

| Write | Effect |
| --- | --- |
| `<pause>` on its own line | Everything after it on the slide appears on the next click |
| `* item` list | Items appear one per click (`-` lists appear at once) |
| `<!-- hide -->` | Leave the slide out of the presentation and exports |
| `%% text` at line start | A private line that never renders |
| `$x^2$`, `$$ … $$` | KaTeX math |
| `![bg right:40%](assets/fig.png)` | Marp background image, here as a right panel |
| `<!-- any other comment -->` | Speaker note for that slide |

Keep media in `assets/` next to the deck and use relative paths. Describe
every image in its alt text.

### Density limits

A slide must fit without scrolling. As a rule of thumb: a title plus at most
~40 words of body text, 6 bullets, or 12 lines of code. If it does not fit,
split the slide rather than shrinking text. Prefer `<pause>` or `*` lists over
many slides when the point builds up step by step.

### Speaker notes

Every content slide gets a note. Notes say what the slide is for, why the
claim follows from the previous slide, what to ask the room, and what
misconception to watch for. Put sources, assumptions and uncertainty in the
notes or on a references slide, never invent citations.

## 4. Stable slide IDs

Every slide carries an ID that feedback, ink and revisions attach to:

```md
---
<!-- slide-id: s-k3x9q2 -->

## Ownership moves
```

Rules — these matter more than formatting:

- **Never change or remove an existing `slide-id`.** Editing a slide's content,
  title or layout keeps its ID. Moving a slide moves its ID with it.
- A **new** slide gets a new ID. A **copied** slide must not keep the original's
  ID. When you **split** a slide, the part that keeps the original point keeps
  the ID; the rest are new slides. When you **merge** slides, keep the ID of the
  slide whose point survives.
- **Do not reuse** the ID of a deleted slide.
- With the CLI available (step 5), leave new slides without an ID and run
  `ids` — it adds only what is missing and repairs duplicates. Without the CLI,
  write `<!-- slide-id: s-xxxxxx -->` yourself with six random lowercase
  letters/digits, unique in the deck, on the line after the `---` (with
  `headingDivider`, on the line after the heading that starts the slide).

## 5. Check your work

Marpora's local CLI runs from a Marpora source checkout (Node.js 24+). Locate
it as `$MARPORA_HOME/scripts/marpora.mjs` or ask the user for the checkout
path; if there is none, skip the commands and review the Markdown by eye.

```sh
node "$MARPORA_HOME/scripts/marpora.mjs" check deck.md --workspace <folder>
node "$MARPORA_HOME/scripts/marpora.mjs" ids deck.md --workspace <folder>
```

`check` validates front matter, theme and rendering, and reports slide-ID
gaps; `ids` fills them. To edit a file the user may also have open, `read` it
first and pass its `sha256` to `write --stdin --expected <sha>`; on a conflict,
read again instead of overwriting their edits. All output is JSON.

Before handing back, review the deck against this list:

- Each slide title states a claim, and the claims read as an argument in order.
- No slide exceeds the density limits; no orphan slide with one bullet.
- Every hard idea has an example and a check question with an answer slide.
- Every content slide has speaker notes.
- Every slide has a unique `slide-id`; existing IDs are untouched.
- `check` passes (when available).

Tell the user what you changed by slide ID and title, and what you were unsure
about. Suggest they look at the deck in Marpora, since the CLI cannot judge
layout.
