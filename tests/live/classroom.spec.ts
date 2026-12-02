import { expect, test, devices } from '@playwright/test'
import { readFileSync } from 'node:fs'

const service = process.env.MARPORA_LIVE_TARGET || 'http://127.0.0.1:8787'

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
  await student.getByRole('button', { name: /B\s*In-order/ }).click()
  await student.getByRole('button', { name: /C\s*Post-order/ }).click()
  await expect(student.getByText('Your answer: C')).toBeVisible()
  await expect(page.getByTestId('live-responses')).toHaveText('Responses: 1')
  await student.getByRole('button', { name: "I'm lost" }).click()
  await expect(student.getByRole('button', { name: 'Sent ✓' })).toBeDisabled()
  await expect(page.getByTestId('live-signals')).toHaveText('Lost 1 · Too fast 0')

  await page.getByRole('button', { name: 'Show results' }).click()
  await expect(audience.getByTestId('live-results')).toContainText('1 · Correct')
  await expect(student.getByText('Correct answer: C')).toBeVisible()
  await page.screenshot({ path: 'test-results/live-presenter.png' })
  await student.screenshot({ path: 'test-results/live-student.png' })
  await audience.screenshot({ path: 'test-results/live-audience.png' })

  // Moving on hides the projected results.
  await page.getByRole('button', { name: 'Next slide', exact: true }).click()
  await expect(audience.getByTestId('live-results')).toHaveCount(0)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'End live session' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^trees-\d{8}-\d{6}Z\.json$/)
  const record = JSON.parse(readFileSync((await file.path())!, 'utf8'))
  expect(record.participants).toBe(1)
  expect(record.polls).toHaveLength(1)
  expect(record.polls[0]).toMatchObject({ slide: 1, slideId: 's-quiz', answer: ['C'], counts: { C: 1 } })
  expect(record.signals).toEqual([expect.objectContaining({ kind: 'lost', slide: 1, slideId: 's-quiz', participant: 'p1' })])
  expect(record.deck.slides.map((slide: { id: string }) => slide.id)).toEqual(['s-intro', 's-quiz', 's-wrap'])
  await expect(student.getByText('This session has ended. Thank you!')).toBeVisible()
  await expect(page.getByTestId('live-panel')).toHaveCount(0)
  expect(failures).toEqual([])
  await phone.close()
})
