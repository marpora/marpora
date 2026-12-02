import { expect, test, devices } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { cloudToken } from '../../playwright.live.config'

const service = process.env.MARPORA_LIVE_TARGET || 'http://127.0.0.1:8787'
// Shared with the next test, which uploads it to Marpora Cloud.
let recordText = ''

const deck = `---
marp: true
theme: marpora-lecture
---
<!-- slide-id: s-intro -->
# Trees and traversal

---
<!-- slide-id: s-quiz -->
<!-- _class: clicker -->
<!-- answer: C -->

## Which traversal visits leaves before their parents?

- **A.** Pre-order
- **B.** In-order
- **C.** Post-order

<!-- Give 60 seconds. -->

---
<!-- slide-id: s-wrap -->
## Wrap-up
`

test('a presenter runs a live question; an anonymous student answers; the record is keyed by slide ID', async ({ page, browser }) => {
  const failures: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await (await chooser).setFiles({ name: 'trees.md', mimeType: 'text/markdown', buffer: Buffer.from(deck) })
  await expect(page.getByTestId('slide-counter')).toHaveText('1/3')

  await page.getByRole('button', { name: 'Present', exact: true }).click()
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Start presentation', exact: true }).click()
  const audience = await popup
  await expect(page.getByTestId('live-start')).toBeEnabled()
  await page.getByTestId('live-start').click()
  const code = (await page.getByTestId('live-code').textContent())!.trim()
  expect(code).toMatch(/^[A-Z0-9]{6}$/)
  await expect(audience.getByTestId('live-join-code')).toHaveText(code)
  await expect(page.getByTestId('live-participants')).toHaveText('0 joined')

  // A student joins from a phone: no account, no install.
  const phone = await browser.newContext({ ...devices['iPhone 13'], locale: 'en-US' })
  const student = await phone.newPage()
  await student.goto(`${service}/j/${code}`)
  await expect(student.getByRole('heading', { level: 1 })).toHaveText('trees')
  await expect(page.getByTestId('live-participants')).toHaveText('1 joined')
  await expect(student.getByText('Slide 1 · Trees and traversal')).toBeVisible()

  await page.getByRole('button', { name: 'Hide join code' }).click()
  await expect(audience.getByTestId('live-join-code')).toHaveCount(0)
  await page.getByRole('button', { name: 'Next slide', exact: true }).click()
  await expect(student.getByText('Slide 2 · Which traversal visits leaves before their parents?')).toBeVisible()
  await page.getByTestId('live-open').click()

  await expect(student.getByRole('heading', { level: 2 })).toHaveText('Which traversal visits leaves before their parents?')
  // "I don't know" is always offered, so nobody has to guess.
  await student.getByRole('button', { name: "? I don't know" }).click()
  await expect(student.getByText("Your answer: I don't know")).toBeVisible()
  await expect(page.getByTestId('live-dont-know')).toContainText('1')
  await student.getByRole('button', { name: /B\s*In-order/ }).click()
  await student.getByRole('button', { name: /C\s*Post-order/ }).click()
  await expect(student.getByText('Your answer: C')).toBeVisible()
  await expect(page.getByTestId('live-responses')).toHaveText('Responses: 1')
  await student.getByRole('button', { name: 'Lost here' }).click()
  await expect(student.getByRole('button', { name: 'Sent ✓' })).toBeDisabled()
  await expect(page.getByTestId('live-signals')).toHaveText('Lost here: 1')

  await page.getByRole('button', { name: 'Show results' }).click()
  await expect(audience.getByTestId('live-results')).toContainText('1 · Correct')
  await expect(audience.getByTestId('live-results')).toContainText("I don't know")
  await expect(student.getByText('Correct answer: C')).toBeVisible()

  // After the reveal: which slide since the previous question was least clear.
  await expect(student.getByRole('heading', { level: 3 })).toHaveText('Before this question, which part was least clear?')
  await student.getByRole('button', { name: /Trees and traversal/ }).click()
  await expect(student.getByText('Thanks. Only the presenter sees this; you can change it.')).toBeVisible()
  const unclear = page.getByTestId('live-unclear')
  await expect(unclear).toContainText('Least clear (1 answered):')
  await expect(unclear).toContainText('All clear: 0')
  await page.screenshot({ path: 'test-results/live-presenter.png' })
  await student.screenshot({ path: 'test-results/live-student.png', fullPage: true })
  await audience.screenshot({ path: 'test-results/live-audience.png' })

  // Going back to the unclear slide hides the projected results.
  await unclear.getByRole('button', { name: /1 · Trees and traversal/ }).click()
  await expect(student.getByText('Slide 1 · Trees and traversal')).toBeVisible()
  await expect(audience.getByTestId('live-results')).toHaveCount(0)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'End live session' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^trees-\d{8}-\d{6}Z\.json$/)
  recordText = readFileSync((await file.path())!, 'utf8')
  const record = JSON.parse(recordText)
  expect(record.version).toBe(2)
  expect(record.participants).toBe(1)
  expect(record.polls).toHaveLength(1)
  expect(record.polls[0]).toMatchObject({ slide: 1, slideId: 's-quiz', answer: ['C'], counts: { C: 1 } })
  expect(record.signals).toEqual([expect.objectContaining({ kind: 'lost', slide: 1, slideId: 's-quiz', participant: 'p1' })])
  expect(record.polls[0].unclear).toEqual({ slides: [{ index: 0, id: 's-intro', title: 'Trees and traversal' }], votes: [expect.objectContaining({ participant: 'p1', slide: 0 })] })
  expect(record.deck.slides.map((slide: { id: string }) => slide.id)).toEqual(['s-intro', 's-quiz', 's-wrap'])
  await expect(student.getByText('This session has ended. Thank you!')).toBeVisible()
  await expect(page.getByTestId('live-panel')).toHaveCount(0)
  expect(failures).toEqual([])
  await phone.close()
})

test('the record uploads to Marpora Cloud and reads back in session history', async ({ page }) => {
  test.skip(!recordText, 'needs the record from the live session above')
  const failures: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  // The desktop shell, stood in for: the keychain holds the test token and the
  // deck folder holds the record just saved. Everything else is real.
  await page.addInitScript(([token, deckText, record]) => {
    const w = window as any
    w.isTauri = true
    let eventId = 0
    localStorage.setItem('marpora.cloud.email', 'dev@example.test')
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback: () => ++eventId,
      invoke: async (cmd: string, args: any) => {
        if (cmd === 'account_token_get') return token
        if (cmd === 'open_document' || cmd === 'read_document') return { path: '/teaching/trees/trees.md', text: deckText, lineEnding: 'lf', bom: false, kind: 'markdown' }
        if (cmd === 'document_stamp') return deckText
        if (cmd === 'read_course_link') { const link = sessionStorage.getItem('test.link'); return link ? JSON.parse(link) : null }
        if (cmd === 'write_course_link') { sessionStorage.setItem('test.link', JSON.stringify({ course: args.course, name: args.name })); return null }
        if (cmd === 'list_session_records') return [{ name: 'trees-session.json', content: record }]
        if (cmd === 'plugin:event|listen') return ++eventId
        return null
      },
    }
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} }
  }, [cloudToken, deck, recordText])
  await page.goto('/')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('cloud-button').click()
  await page.getByTestId('upload-folder').click()
  const courseDialog = page.getByTestId('course-dialog')
  await expect(courseDialog.getByLabel('Course name')).toHaveValue('trees')
  await courseDialog.getByRole('button', { name: 'Upload' }).click()
  await expect(page.getByTestId('cloud-notice')).toHaveText(/Session records uploaded to Marpora Cloud\./)

  await page.getByTestId('cloud-button').click()
  await page.getByTestId('history-button').click()
  const history = page.getByTestId('session-history')
  await expect(history.getByRole('navigation').getByRole('button', { name: /trees/ })).toHaveAttribute('aria-current', 'true')
  await expect(history.getByTestId('history-list')).toContainText("1 joined · Polls: 1 · Didn't follow: 2")
  await history.getByTestId('history-list').getByRole('button').first().click()
  const poll = history.getByTestId('history-poll')
  await expect(poll.locator('small').first()).toHaveText('Slide 2')
  await expect(poll).toContainText('Which traversal visits leaves before their parents?')
  await expect(poll).toContainText('100% correct · Votes: 1')
  const feedback = history.getByTestId('history-feedback')
  await expect(feedback.getByRole('row', { name: /1 · Trees and traversal/ })).toContainText('1')
  await expect(feedback).toContainText('2 · Which traversal visits leaves before their parents?')
  await history.screenshot({ path: 'test-results/live-history.png' })
  expect(failures).toEqual([])
})
