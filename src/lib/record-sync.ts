// Upload queue for live session records. The file beside the deck is the
// original; this queue only remembers what still has to reach Marpora Cloud,
// so a failed upload never affects the class. Entries hold the record itself
// (tens of KB), because the deck folder may not be accessible on a later launch.
import { CloudError, putRecord } from './cloud'
import type { LiveRecord } from './live'

export interface PendingRecord {
  id: string
  /** Deck the record came from, for the folder's course link. */
  documentPath: string | null
  /** Course chosen for it; undefined until the folder has a course. */
  course?: string | null
  record: LiveRecord
}

const queueKey = 'marpora.cloud.pending'
const MAX_ENTRIES = 200
const MAX_BYTES = 4_000_000

/** Cloud record ID: join code plus the start time as the desktop file stamp. */
export function recordId(record: Pick<LiveRecord, 'code' | 'startedAt'>): string | null {
  const time = new Date(record.startedAt)
  if (!/^[A-Z0-9]{6}$/.test(record.code || '') || Number.isNaN(time.getTime())) return null
  return `${record.code}-${time.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '').replace('T', '-')}`
}

/** A version 1 or 2 record parsed from a session file, or null. */
export function parseRecord(text: string): LiveRecord | null {
  try {
    const record = JSON.parse(text)
    return record && (record.version === 1 || record.version === 2) && Array.isArray(record.polls) && Array.isArray(record.signals) && recordId(record) ? record : null
  } catch { return null }
}

export function loadQueue(): PendingRecord[] {
  try {
    const value = JSON.parse(localStorage.getItem(queueKey) || '[]')
    return Array.isArray(value) ? value.filter(entry => entry && typeof entry.id === 'string' && entry.record) : []
  } catch { return [] }
}

export function saveQueue(queue: PendingRecord[]) {
  // Oldest entries go first when space runs out; their files are still on disk.
  let kept = queue.slice(-MAX_ENTRIES)
  while (kept.length && JSON.stringify(kept).length > MAX_BYTES) kept = kept.slice(1)
  try { if (kept.length) localStorage.setItem(queueKey, JSON.stringify(kept)); else localStorage.removeItem(queueKey) } catch { /* Optional. */ }
}

/** Add or replace entries by ID. An entry without a `course` key keeps the queued choice; `course: undefined` clears it. */
export function enqueue(...entries: PendingRecord[]) {
  const queue = loadQueue()
  for (const entry of entries) {
    const index = queue.findIndex(item => item.id === entry.id)
    if (index >= 0) queue[index] = { ...queue[index], ...entry, course: Object.hasOwn(entry, 'course') ? entry.course : queue[index].course }
    else queue.push(entry)
  }
  saveQueue(queue)
}

/** Give every queued record from a deck's folder that course. */
export function assignCourse(documentPath: string, course: string | null) {
  const folder = folderOf(documentPath)
  saveQueue(loadQueue().map(entry => entry.documentPath && folderOf(entry.documentPath) === folder && entry.course === undefined ? { ...entry, course } : entry))
}

export const folderOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '')
export const folderName = (path: string) => folderOf(path).split(/[\\/]/).pop() || path

export interface SyncResult {
  uploaded: number
  /** Deck paths whose folder still needs a course before its records can go. */
  needsCourse: string[]
  /** Why syncing stopped early (offline, signed out, service error). */
  stopped: CloudError | null
}

/**
 * Upload what can be uploaded now. `linkFor` resolves a deck folder's course
 * (null when the folder has none yet). Records the service will never accept
 * are dropped from the queue; their files stay beside the deck.
 */
export async function uploadPending(token: string, linkFor: (documentPath: string) => Promise<string | null>, upload = putRecord): Promise<SyncResult> {
  const result: SyncResult = { uploaded: 0, needsCourse: [], stopped: null }
  const links = new Map<string, string | null>()
  for (const entry of loadQueue()) {
    let course = entry.course
    if (course === undefined) {
      const folder = entry.documentPath ? folderOf(entry.documentPath) : null
      if (folder && entry.documentPath && !links.has(folder)) links.set(folder, await linkFor(entry.documentPath).catch(() => null))
      course = folder ? links.get(folder) : null
      if (!course) {
        if (entry.documentPath && !result.needsCourse.some(path => folderOf(path) === folder)) result.needsCourse.push(entry.documentPath)
        if (entry.documentPath) continue
      }
    }
    try {
      await upload(token, entry.id, course ?? null, entry.record)
      saveQueue(loadQueue().filter(item => item.id !== entry.id))
      result.uploaded++
    } catch (error) {
      const failure = error instanceof CloudError ? error : new CloudError('internal', 0)
      if (failure.status === 400 && failure.code === 'unknown_course') {
        // The folder's link names a course this account does not have (for
        // example a deck folder shared through git): ask for a course again.
        enqueue({ ...entry, course: undefined })
        if (entry.documentPath) {
          links.set(folderOf(entry.documentPath), null)
          if (!result.needsCourse.some(path => folderOf(path) === folderOf(entry.documentPath!))) result.needsCourse.push(entry.documentPath)
        }
        continue
      }
      if (failure.status === 400 || failure.status === 413) { saveQueue(loadQueue().filter(item => item.id !== entry.id)); continue }
      result.stopped = failure
      break
    }
  }
  return result
}
