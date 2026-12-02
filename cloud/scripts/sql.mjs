/** SQL statements of a migration file, without comments. */
export function statements(sql) {
  return sql.split('\n').filter(line => !line.trim().startsWith('--')).join('\n').split(';').map(part => part.trim()).filter(Boolean)
}
