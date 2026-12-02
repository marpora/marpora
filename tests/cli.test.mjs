import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
const run = (root, args, input) => {
  const result = spawnSync(process.execPath, ['scripts/marpora.mjs', ...args, '--workspace', root], { input, encoding: 'utf8' })
  return { status: result.status, data: JSON.parse(result.stdout || result.stderr) }
}
test('agent creates, reads, updates and checks a deck without overwriting concurrent edits', async () => {
  const root = await mkdtemp(join(tmpdir(), 'marpora-cli-'))
  try {
    assert.equal(run(root, ['init', root]).status, 0)
    const deck = '---\nmarp: true\n---\n\n# Hello\n\n---\n\n## Second\n'
    assert.equal(run(root, ['write', 'deck.md', '--stdin'], deck).status, 0)
    const read = run(root, ['read', 'deck.md']).data
    assert.equal(read.text, deck)
    assert.equal(run(root, ['write', 'deck.md', '--stdin'], 'overwrite').status, 1)
    assert.equal(run(root, ['check', 'deck.md']).data.slides, 2)
    await writeFile(join(root, 'deck.md'), 'human revision')
    assert.equal(run(root, ['write', 'deck.md', '--stdin', '--expected', read.sha256], deck).status, 1)
    assert.equal(await readFile(join(root, 'deck.md'), 'utf8'), 'human revision')
    const latest = run(root, ['read', 'deck.md']).data
    assert.equal(run(root, ['write', 'deck.md', '--stdin', '--expected', latest.sha256], deck).status, 0)
    assert.equal(run(root, ['write', '../escaped.md', '--stdin'], deck).status, 1)
    try {
      await symlink(join(root, 'deck.md'), join(root, 'link.md'))
      assert.equal(run(root, ['read', 'link.md']).status, 1)
    } catch (error) { if (process.platform !== 'win32' || error.code !== 'EPERM') throw error }
    assert.equal(run(root, ['create', 'template.md', '--template', 'orbit']).status, 0)
    assert.equal(run(root, ['check', 'template.md']).data.valid, true)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('ids gives every slide a stable ID once and check reports the gaps', async () => {
  const root = await mkdtemp(join(tmpdir(), 'marpora-cli-'))
  try {
    const deck = '---\nmarp: true\n---\n\n<!-- slide-id: intro -->\n# Hello\n\n---\n\n## Second\n\n---\n<!-- slide-id: intro -->\n## Copied\n'
    assert.equal(run(root, ['write', 'deck.md', '--stdin'], deck).status, 0)
    const before = run(root, ['check', 'deck.md']).data
    assert.deepEqual(before.slideIds, ['intro', null, null])
    assert.deepEqual(before.slideIdIssues, { missing: 1, invalid: 0, duplicate: 1, extra: 0 })
    const assigned = run(root, ['ids', 'deck.md'])
    assert.equal(assigned.status, 0)
    assert.equal(assigned.data.slideIds[0], 'intro')
    assert.equal(new Set(assigned.data.slideIds).size, 3)
    const text = await readFile(join(root, 'deck.md'), 'utf8')
    assert.match(text, /## Second/)
    assert.equal(run(root, ['check', 'deck.md']).data.action, undefined)
    const again = run(root, ['ids', 'deck.md']).data
    assert.deepEqual(again.changes, [])
    assert.deepEqual(again.slideIds, assigned.data.slideIds)
    assert.equal(await readFile(join(root, 'deck.md'), 'utf8'), text)
  } finally { await rm(root, { recursive: true, force: true }) }
})
