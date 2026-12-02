# Marpora skills

Agent skills that teach AI coding tools how to write Marpora decks.

| Skill | What it does |
| --- | --- |
| [marpora-slides](marpora-slides/SKILL.md) | Brief → argument outline → Marp deck with speaker notes, check questions and stable slide IDs, verified with the local CLI |

## Install for Claude Code

Personal (all projects):

```sh
ln -s "$(pwd)/skills/marpora-slides" ~/.claude/skills/marpora-slides
```

One workspace only: copy or link the folder into that workspace's
`.claude/skills/`.

The skill calls the CLI as `$MARPORA_HOME/scripts/marpora.mjs`. Set
`MARPORA_HOME` to this checkout (for example in your shell profile), and run
`npm ci` once. Without it, the skill still writes decks and assigns slide IDs
by hand, but skips validation.

Other agents that read `SKILL.md`-style instructions can use the same folder.
