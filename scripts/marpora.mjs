#!/usr/bin/env node
import { readFile, writeFile, mkdir, readdir, realpath, lstat, link, unlink } from 'node:fs/promises'
import { resolve, relative, dirname, extname, join, isAbsolute, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Marp } from '@marp-team/marp-core'
import { parse } from 'yaml'
import { slideIds, slideIdReport, assignSlideIds } from '../src/lib/slide-ids.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const MAX = 16 * 1024 * 1024
const checkout = fileURLToPath(new URL('../', import.meta.url))
const help = `Marpora local AI CLI (Node.js 24+)
  init <directory>                          Create a workspace (never replaces files)
  list [--workspace <directory>]            List Markdown documents
  read <file> [--workspace <directory>]     Return source and SHA-256 revision
  write <file> --stdin [--expected <sha>]    Create or update UTF-8 Markdown
  check <file> [--workspace <directory>]    Validate and render Marp syntax
  ids <file> [--workspace <directory>]      Give every slide a stable slide-id
  templates                               List included presentation packs
  create <file> --template <name>           Create from a built-in pack (see templates)

All output is JSON. Workspace defaults to the current directory.
Existing writes require --expected with the SHA from read. No API key, cloud,
MCP server, model call or telemetry. Files are readable by any local AI tool.`

function argumentsFor(argv) {
  const positionals = [], flags = {}
  for (let i = 0; i < argv.length; i++) {
    const part = argv[i]
    if (part === '--stdin') flags.stdin = true
    else if (['--workspace', '--expected', '--template'].includes(part)) {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`Missing value for ${part}`)
      flags[part.slice(2)] = argv[++i]
    } else if (part.startsWith('-')) throw new Error(`Unknown option: ${part}`)
    else positionals.push(part)
  }
  return { positionals, flags }
}
async function target(root, name, exists = true) {
  if (!name || isAbsolute(name) || !/\.(md|markdown|mdown|txt)$/i.test(name)) throw new Error('Choose a relative Markdown filename')
  const path = resolve(root, name)
  if (!relative(root, path) || relative(root, path).split(sep).includes('..')) throw new Error('File must stay inside the workspace')
  const parent = await realpath(dirname(path))
  if (parent !== root && !parent.startsWith(root + sep)) throw new Error('Parent escapes the workspace')
  // Do not follow symlinks, even when they point back into the workspace.
  try { if ((await lstat(path)).isSymbolicLink()) throw new Error('Symlink files are not supported') }
  catch (error) { if (error.code !== 'ENOENT' || exists) throw error }
  return path
}
async function source(path) {
  const bytes = await readFile(path)
  if (bytes.length > MAX) throw new Error('Document exceeds 16 MB')
  return { bytes, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }
}
async function input() {
  const parts = []; let size = 0
  for await (const part of process.stdin) { size += part.length; if (size > MAX) throw new Error('Document exceeds 16 MB'); parts.push(part) }
  const bytes = Buffer.concat(parts)
  new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  return bytes
}
async function write(root, name, bytes, expected) {
  const path = await target(root, name, false)
  // Serialize cooperating CLI writers, then compare bytes before atomic rename.
  const lock = `${path}.marpora-lock`
  let handle
  try {
    handle = await import('node:fs/promises').then(fs => fs.open(lock, 'wx'))
    let current
    try { current = (await source(path)).bytes } catch (error) { if (error.code !== 'ENOENT') throw error }
    if (current && (!expected || hash(current) !== expected)) throw new Error('Conflict: read the file again and pass its SHA-256 with --expected')
    if (!current && expected) throw new Error('Conflict: file no longer exists')
    const temporary = join(dirname(path), `.marpora-${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, bytes, { flag: 'wx', mode: current ? (await lstat(path)).mode : 0o644 })
      // Recheck immediately before committing, including symlink replacement.
      if (current) {
        await target(root, name)
        if (hash((await source(path)).bytes) !== expected) throw new Error('Conflict: file changed during write')
        await import('node:fs/promises').then(fs => fs.rename(temporary, path))
      } else { await link(temporary, path); await unlink(temporary) }
    } finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error }) }
    return { path: relative(root, path), sha256: hash(bytes), bytes: bytes.length }
  } finally { if (handle) { await handle.close(); await unlink(lock) } }
}
async function list(root, directory = root) {
  const files = []
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (item.isSymbolicLink() || item.name.startsWith('.') || ['node_modules', 'target', 'dist', 'assets'].includes(item.name)) continue
    const path = join(directory, item.name)
    if (item.isDirectory()) files.push(...await list(root, path))
    else if (/\.(md|markdown|mdown|txt)$/i.test(item.name)) files.push(relative(root, path))
    if (files.length > 10000) throw new Error('Workspace exceeds 10000 documents')
  }
  return files.sort()
}
async function templates() {
  const packs = []
  for (const name of JSON.parse(await readFile(join(checkout, 'templates', 'builtins.json'), 'utf8'))) {
    const folder = join(checkout, 'templates', name)
    const files = await readdir(folder)
    packs.push({ name, starter: files.find(file => extname(file) === '.md'), folder })
  }
  return packs
}
async function themes() {
  const css = []
  for (const pack of await templates()) {
    for (const file of await readdir(pack.folder)) if (file.endsWith('.css')) css.push(await readFile(join(pack.folder, file), 'utf8'))
  }
  // The editor always includes the UIC course theme; check against the same set.
  css.push(await readFile(join(checkout, 'examples', 'uic', 'theme', 'uic-cs.css'), 'utf8'))
  return css
}
function renderDeck(text, css) {
  const marp = new Marp({ html: true, script: false })
  for (const theme of css) marp.themeSet.add(theme)
  slideIds(marp)
  const env = {}
  const rendered = marp.render(text, env)
  return { marp, rendered, slides: env.marporaSlides || [] }
}
async function deck(root, name) {
  const path = await target(root, name); const { text, bytes } = await source(path)
  const header = text.match(/^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  const frontmatter = header ? parse(header[1]) : null
  if (!frontmatter || frontmatter.marp !== true) throw new Error('Set marp: true in YAML front matter')
  const { marp, rendered, slides } = renderDeck(text, await themes())
  const theme = frontmatter.theme || 'default'
  if (!marp.themeSet.has(theme)) throw new Error(`Unknown theme: ${theme}`)
  return { text, bytes, rendered, slides, theme }
}
async function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h') || process.argv.length < 3) { console.log(help); return }
  const { positionals: [command, name, ...extra], flags } = argumentsFor(process.argv.slice(2))
  if (extra.length) throw new Error('Too many positional arguments')
  if (command === 'init') {
    if (!name) throw new Error('Specify a directory')
    const root = resolve(name); await mkdir(root, { recursive: true })
    const canonical = await realpath(root)
    const state = join(canonical, '.marpora'); await mkdir(state, { recursive: true })
    if ((await lstat(state)).isSymbolicLink()) throw new Error('Workspace metadata cannot be a symlink')
    const manifest = join(state, 'workspace.json')
    await writeFile(manifest, JSON.stringify({ version: 1, assets: 'assets' }, null, 2) + '\n', { flag: 'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error })
    await mkdir(join(canonical, 'assets'), { recursive: true })
    console.log(JSON.stringify({ workspace: canonical, files: await list(canonical) })); return
  }
  if (command === 'templates') { console.log(JSON.stringify((await templates()).map(({ name }) => ({ name })))); return }
  const root = await realpath(resolve(flags.workspace || '.'))
  if (command === 'list') { console.log(JSON.stringify({ files: await list(root) })); return }
  if (command === 'read') {
    const path = await target(root, name); const { text, bytes } = await source(path)
    console.log(JSON.stringify({ path: relative(root, path), sha256: hash(bytes), text })); return
  }
  if (command === 'write') {
    if (!flags.stdin) throw new Error('Use --stdin to supply Markdown')
    console.log(JSON.stringify(await write(root, name, await input(), flags.expected))); return
  }
  if (command === 'create') {
    const pack = (await templates()).find(pack => pack.name === flags.template)
    if (!pack?.starter) throw new Error(`Choose --template ${(await templates()).map(pack => pack.name).join(', ')}`)
    // Marpora ships the named themes; external renderers must load the pack CSS.
    const bytes = await readFile(join(pack.folder, pack.starter))
    const result = await write(root, name, bytes)
    console.log(JSON.stringify({ ...result, theme: pack.name, note: 'Marpora includes this theme offline. Other renderers need the pack CSS.' })); return
  }
  if (command === 'check') {
    const { bytes, rendered, slides, theme } = await deck(root, name)
    const report = slideIdReport(slides)
    const slideId = { missing: report.missing.length, invalid: report.invalid.length, duplicate: report.duplicate.length, extra: report.extra.length }
    const ids = slideId.missing + slideId.invalid + slideId.duplicate ? 'Run ids to give every slide a unique slide-id.' : undefined
    console.log(JSON.stringify({ valid: true, slides: rendered.comments.length, theme, sha256: hash(bytes), slideIds: report.ids, slideIdIssues: slideId, ...(ids && { action: ids }), note: 'Syntax/render check; review layout and linked assets in Marpora.' })); return
  }
  if (command === 'ids') {
    const { text, bytes, slides } = await deck(root, name)
    const { text: next, ids, changes } = assignSlideIds(text, slides)
    if (!changes.length) { console.log(JSON.stringify({ path: name, sha256: hash(bytes), slideIds: ids, changes })); return }
    // Verify the result before writing: same slide count, every ID now valid and unique.
    const after = slideIdReport(renderDeck(next, await themes()).slides)
    if (after.ids.length !== slides.length || after.ids.some(id => id === null)) throw new Error('Could not place slide IDs safely; add them by hand')
    const result = await write(root, name, Buffer.from(next, 'utf8'), hash(bytes))
    console.log(JSON.stringify({ ...result, slideIds: after.ids, changes })); return
  }
  throw new Error(`Unknown command: ${command}`)
}
main().catch(error => { console.error(JSON.stringify({ error: error.message })); process.exitCode = 1 })
