import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export function platforms(root = projectRoot) {
  const values = JSON.parse(readFileSync(resolve(root, 'release/platforms.json'), 'utf8'))
  if (!Array.isArray(values) || !values.length) throw new Error('No release platforms configured')
  const ids = new Set()
  for (const item of values) {
    if (!/^(darwin|windows|linux)-(aarch64|x86_64)$/.test(item.id) || ids.has(item.id) || !['dmg','exe','appimage'].includes(item.kind)) throw new Error('Invalid or duplicate release platform')
    for (const field of ['installer', 'updater']) if (!/^[\w.{}-]+$/.test(item[field]) || !item[field].includes('{version}')) throw new Error(`Invalid platform ${field}`)
    if (item.updaterSource.includes('..') || item.updaterSource.startsWith('/')) throw new Error('Invalid updater source')
    ids.add(item.id)
  }
  return values
}
export const versioned = (name, version) => name.replaceAll('{version}', version)
export function releasePlatforms(version, root = projectRoot) { return platforms(root).map(p => ({ ...p, installer: versioned(p.installer, version), updater: versioned(p.updater, version), updaterSource: versioned(p.updaterSource, version) })) }
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify({ include: platforms() }))
