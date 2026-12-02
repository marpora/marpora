# Built-in themes

Set `theme:` in front matter to the theme name. `marpora templates` lists the
packs and `marpora create deck.md --template <pack>` starts from a pack's
seven-slide starter, which is the best example of its classes in use.

| Pack | `theme:` | Use for | Slide classes (`<!-- _class: … -->`) |
| --- | --- | --- | --- |
| lecture | `marpora-lecture` | Lectures with clicker questions | `title`, `section`, `divider`, `clicker`, `answer`, `closing` |
| chalk | `marpora-chalk` | Teaching, workshops | `title`, `section`, `statement`, `question`, `answer`, `compact`, `closing` |
| thesis | `marpora-thesis` | Research talks, defenses | `title`, `section`, `statement`, `equation`, `compact`, `closing` |
| mono | `marpora-mono` | Systems / engineering workshops (dark) | `title`, `section`, `statement`, `compact`, `closing` |
| nordic | `marpora-nordic` | Technical reviews | `title`, `section`, `statement`, `compact`, `closing` |
| brief | `marpora-brief` | Business decisions | `title`, `section`, `statement`, `decision`, `compact`, `closing` |
| orbit | `marpora-orbit` | Product launches, keynotes | `title`, `section`, `statement`, `visual`, `light`, `compact`, `closing` |
| — | `uic-cs` | UIC CS course decks | `title`, `divider`, `clicker`, `answer` |

`compact` slightly reduces type size for a dense slide; prefer splitting.
Classes combine: `<!-- _class: statement light -->`.

## Block helpers

Most packs (chalk, thesis, brief, nordic, mono, orbit):

- `<div class="columns">` two columns, `<div class="columns three">` three;
  each column is a child `<div>`.
- `<div class="flow">` with `<span>` steps: a left-to-right process.
- `<div class="callout">…</div>` one highlighted takeaway.
- `<div class="caption">…</div>` small text under a figure or table.
- thesis: `<div class="definition">`, `<div class="reference">`.
- chalk: `<div class="lesson-step">1</div>` numbered marker.
- orbit: `<span class="number">01</span>` large index numbers.

lecture and uic-cs:

- `<div class="cols">` two columns, `<div class="cols3">` three.
- `<div class="box">` tinted panel; `<span class="ok">` / `<span class="bad">`
  for right/wrong; `<span class="small">`, `<span class="tag">`.

Leave a blank line after an opening `<div>` and before its closing `</div>`
so the Markdown inside is still parsed:

```md
<div class="columns">
<div>

### Before

Text with **Markdown**.

</div>
<div>

### After

More text.

</div>
</div>
```

## Check questions

In lecture and uic-cs, a question slide uses `clicker`, followed by an
`answer` slide that explains why each wrong option is wrong. In chalk use
`question` and `answer`. Use lettered options:

```md
---
<!-- slide-id: s-q4m81a -->
<!-- _class: clicker -->

## Which traversal visits leaves before their parents?

- **A.** Pre-order
- **B.** In-order
- **C.** Post-order

<!-- Give 60 seconds for peer discussion before revealing the answer. Common wrong answer: B. -->
```

Write distractors from real misconceptions, not filler, and say in the notes
which misconception each one tests.

Mark the correct option with `<!-- answer: C -->` (or `B, D`). It never shows
in speaker notes. In a Marpora live session, any slide whose list items start
`A.`, `B.`, `C.` … in order becomes a question students answer on their
phones, and the answer is revealed when the presenter shows results. Keep
options short (under ~80 characters) so they fit on a phone.
