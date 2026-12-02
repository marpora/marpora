import { beforeEach, describe, expect, test } from 'vitest'
import { CloudError } from '../src/lib/cloud'
import type { LiveRecord } from '../src/lib/live'
import { assignCourse, enqueue, loadQueue, parseRecord, recordId, uploadPending } from '../src/lib/record-sync'

const record = (code: string, startedAt = '2026-12-01T14:30:05.123Z'): LiveRecord =>
  ({ version: 1, code, title: 't', startedAt, endedAt: startedAt, participants: 1, polls: [], signals: [] })
const entry = (code: string, documentPath: string | null = '/course/cs461/week1.md', course?: string | null) =>
  ({ id: recordId(record(code))!, documentPath, record: record(code), ...(course === undefined ? {} : { course }) })

beforeEach(() => localStorage.clear())

describe('record IDs and files', () => {
  test('match the desktop file stamp and the service', () => {
    expect(recordId(record('ABC234'))).toBe('ABC234-20261201-143005Z')
    expect(recordId(record('bad'))).toBeNull()
    expect(parseRecord(JSON.stringify(record('ABC234')))).toMatchObject({ code: 'ABC234' })
    expect(parseRecord('{"version":2}')).toBeNull()
    expect(parseRecord('not json')).toBeNull()
  })
})

describe('the upload queue', () => {
  test('keeps a course choice unless an entry clears it', () => {
    enqueue(entry('AAA222'))
    assignCourse('/course/cs461/week2.md', 'c-1')
    expect(loadQueue()[0].course).toBe('c-1')
    enqueue(entry('AAA222'))
    expect(loadQueue()[0].course).toBe('c-1')
    enqueue({ ...entry('AAA222'), course: undefined })
    expect(loadQueue()[0].course).toBeUndefined()
    expect(loadQueue()).toHaveLength(1)
  })

  test('uploads linked folders, holds unlinked ones and stops when offline', async () => {
    enqueue(entry('AAA222'), entry('BBB333', '/elsewhere/talk.md'), entry('CCC444', '/course/cs461/week2.md'))
    const sent: [string, string | null][] = []
    const result = await uploadPending('token', async path => path.startsWith('/course/cs461/') ? 'c-461' : null, async (_token, id, course) => { sent.push([id, course]); return { id } })
    expect(sent).toEqual([['AAA222-20261201-143005Z', 'c-461'], ['CCC444-20261201-143005Z', 'c-461']])
    expect(result).toMatchObject({ uploaded: 2, needsCourse: ['/elsewhere/talk.md'], stopped: null })
    expect(loadQueue().map(item => item.record.code)).toEqual(['BBB333'])

    assignCourse('/elsewhere/talk.md', 'c-talk')
    const offline = await uploadPending('token', async () => null, async () => { throw new CloudError('offline', 0) })
    expect(offline.stopped?.code).toBe('offline')
    expect(loadQueue()).toHaveLength(1)
  })

  test('drops records the service refuses and asks again for a foreign course', async () => {
    enqueue(entry('AAA222', '/a/deck.md'), entry('BBB333', '/b/deck.md'))
    const result = await uploadPending('token', async () => 'c-not-mine', async (_token, id) => {
      throw id.startsWith('AAA') ? new CloudError('invalid_record', 400) : new CloudError('unknown_course', 400)
    })
    expect(result.needsCourse).toEqual(['/b/deck.md'])
    expect(loadQueue().map(item => [item.record.code, item.course])).toEqual([['BBB333', undefined]])
  })
})
