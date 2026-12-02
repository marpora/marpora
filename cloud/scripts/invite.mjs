// Create an invite for the deployed service and print it once:
//   npm run invite -- [--uses 1] [--days 30] [--note "who it is for"]
// Only the invite's SHA-256 is stored. Needs `npx cf auth login`.
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { createHash, randomInt } from 'node:crypto'

const DATABASE_ID = 'd73fe3ee-48aa-4480-bc14-c145fba5ffbd'
const { values } = parseArgs({ options: { uses: { type: 'string', default: '1' }, days: { type: 'string', default: '30' }, note: { type: 'string', default: '' } } })
const uses = Number(values.uses), days = Number(values.days)
if (!Number.isInteger(uses) || uses < 1 || !Number.isFinite(days) || days <= 0) throw new Error('--uses must be a positive integer and --days a positive number')

const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const group = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('')
const code = `${group()}-${group()}-${group()}`
const now = new Date()
const body = {
  sql: 'INSERT INTO invites (id, code_hash, note, max_uses, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  params: [`i-${group().toLowerCase()}${group().toLowerCase()}`, createHash('sha256').update(code).digest('hex'), values.note.slice(0, 200), String(uses), new Date(now.getTime() + days * 86_400_000).toISOString(), now.toISOString()],
}
execFileSync('npx', ['cf', 'd1', 'raw', DATABASE_ID, '--body', JSON.stringify(body)], { stdio: ['ignore', 'ignore', 'inherit'] })
console.log(`Invite: ${code}  (${uses} use${uses === 1 ? '' : 's'}, expires ${body.params[4].slice(0, 10)})`)
