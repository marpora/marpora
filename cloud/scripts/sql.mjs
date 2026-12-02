import { readdirSync, readFileSync } from 'node:fs'

/** SQL statements of a migration file, without comments. */
/** The first `files` migrations (all by default) in order, as statements. */
export function migrations(files = Infinity) {
  const folder = new URL('../migrations/', import.meta.url)
  return readdirSync(folder).filter(name => name.endsWith('.sql')).sort().slice(0, files).flatMap(name => statements(readFileSync(new URL(name, folder), 'utf8')))
}

export function statements(sql) {
  return sql.split('\n').filter(line => !line.trim().startsWith('--')).join('\n').split(';').map(part => part.trim()).filter(Boolean)
}
