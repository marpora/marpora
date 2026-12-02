import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

async function start(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  await page.getByRole('button', { name: 'Editor and preview', exact: true }).click()
  await page.getByRole('textbox', { name: 'Markdown editor' }).fill('---\nmarp: true\nsize: 4:3\n---\n# Annotate this idea\n\n<!-- PRIVATE INSTRUCTOR NOTE -->\n\n---\n# A fresh slide\n\n---\n# The last slide')
  // Editor cursor following can select a later slide after fill, especially in
  // WebKit. Start the presentation explicitly from the first rendered slide.
  await page.locator('.slide-strip').getByTitle('Annotate this idea', { exact: true }).click()
  await expect(page.getByTestId('slide-counter')).toHaveText('1/3')
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Start presentation', exact: true }).click()
  const audience = await popup
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled()
  return audience
}
async function tools(page: Page) {
  const toggle = page.getByRole('button', { name: 'Drawing tools', exact: true })
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
}
async function draw(page: Page, tool = 'Pen (P)') {
  await tools(page)
  await page.getByRole('button', { name: tool, exact: true }).click()
  const bounds = (await page.getByTestId('ink-surface').boundingBox())!
  await page.mouse.move(bounds.x + bounds.width * .2, bounds.y + bounds.height * .35)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * .65, bounds.y + bounds.height * .35, { steps: 12 })
  await page.mouse.up()
}
const paths = (page: Page) => page.getByTestId('ink-surface').locator('path[data-ink-id]')

test('ink synchronizes in both directions, survives resize and reconnect, stays with its slide, and never changes the document', async ({ page }) => {
  const audience = await start(page)
  await draw(page)
  await expect(paths(audience)).toHaveCount(1)
  expect(await paths(page).first().getAttribute('d')).toBe(await paths(audience).first().getAttribute('d'))
  const initial = await paths(audience).first().getAttribute('d')
  if (await audience.evaluate(() => document.fullscreenEnabled)) {
    await audience.bringToFront()
    await audience.getByRole('button', { name: 'Toggle fullscreen', exact: true }).click()
    // Chromium can deny fullscreen in automated popup windows. Both a real
    // transition and a nonfatal permission error must preserve the annotations.
    await expect.poll(() => audience.evaluate(() => document.fullscreenElement ? 'fullscreen' : document.querySelector('.fullscreen-error')?.textContent ? 'denied' : 'pending')).not.toBe('pending')
    await expect(paths(audience)).toHaveAttribute('d', initial!)
    if (await audience.evaluate(() => !!document.fullscreenElement)) {
      await audience.getByRole('button', { name: 'Toggle fullscreen', exact: true }).click()
      await expect.poll(() => audience.evaluate(() => !!document.fullscreenElement)).toBe(false)
    } else await expect(audience.locator('.fullscreen-error')).toBeVisible()
  }
  await audience.setViewportSize({ width: 640, height: 900 })
  await expect(paths(audience)).toHaveAttribute('d', initial!)
  const rect = (await audience.getByTestId('ink-surface').boundingBox())!
  expect(rect.width / rect.height).toBeCloseTo(4 / 3, 2)
  await audience.keyboard.press('ArrowRight')
  await expect(paths(audience)).toHaveCount(0)
  await draw(audience, 'Highlighter (H)')
  await expect(paths(page)).toHaveCount(1)
  await expect(paths(page)).toHaveAttribute('opacity', '0.35')
  await audience.getByRole('button', { name: 'Pointer (V)', exact: true }).click()
  await audience.keyboard.press('ArrowLeft')
  await expect(paths(audience)).toHaveAttribute('d', initial!)
  await audience.reload()
  await expect(paths(audience)).toHaveAttribute('d', initial!)
  expect(await audience.getByTitle('Audience slide').getAttribute('srcdoc')).not.toContain('PRIVATE INSTRUCTOR NOTE')
  mkdirSync('output/presentation', { recursive: true })
  await audience.screenshot({ path: `output/presentation/ink-${test.info().project.name || 'chromium'}.png` })
  await audience.keyboard.press('p')
  await audience.keyboard.press('Escape')
  await expect(audience.getByRole('button', { name: 'Pointer (V)', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('presenter')).toBeVisible()
  await audience.keyboard.press('Escape')
  await expect(page.getByTestId('presenter')).toHaveCount(0)
  await expect(page.getByTestId('ink-save-dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Don’t save', exact: true }).click()
  await expect(page.getByTestId('ink-save-dialog')).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Markdown editor' })).toContainText('PRIVATE INSTRUCTOR NOTE')
  await expect(page.getByRole('textbox', { name: 'Markdown editor' })).not.toContainText('data-ink-id')
})

test('eraser, undo and clear are synchronized and a new presentation starts without ink', async ({ page }) => {
  const audience = await start(page)
  await draw(audience)
  await expect(paths(page)).toHaveCount(1)
  await tools(audience)
  await audience.getByRole('button', { name: 'Eraser (E)', exact: true }).click()
  const bounds = (await audience.getByTestId('ink-surface').boundingBox())!
  await audience.mouse.click(bounds.x + bounds.width * .45, bounds.y + bounds.height * .35)
  await expect(paths(page)).toHaveCount(0)
  await draw(page)
  await draw(page, 'Highlighter (H)')
  await expect(paths(audience)).toHaveCount(2)
  await tools(audience)
  await audience.getByRole('button', { name: 'Undo stroke', exact: true }).click()
  await expect(paths(page)).toHaveCount(1)
  await audience.getByRole('button', { name: 'Clear this slide', exact: true }).click()
  await expect(paths(page)).toHaveCount(0)
  await draw(audience)
  await expect(paths(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'End presentation', exact: false }).click()
  await expect(page.getByTestId('presenter')).toHaveCount(0)
  // Escape ended the presentation; a repeated Escape must not discard the ink.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('ink-save-dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Don’t save', exact: true }).click()
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Start presentation', exact: true }).click()
  const next = await popup
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled()
  await expect(paths(next)).toHaveCount(0)
  await next.close()
})

test('mouse clicks turn slides while the drawing tools stay tucked in the corner', async ({ page }) => {
  const audience = await start(page)
  const shell = audience.getByTestId('audience')
  await expect(audience.getByRole('toolbar', { name: 'Drawing tools' })).toHaveCount(0)
  const bounds = (await audience.getByTestId('ink-surface').boundingBox())!
  await audience.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(shell).toHaveAttribute('data-slide', '1')
  await audience.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, { button: 'right' })
  await expect(shell).toHaveAttribute('data-slide', '0')
  await draw(audience)
  await expect(paths(page)).toHaveCount(1)
  await expect(shell).toHaveAttribute('data-slide', '0')
  await audience.getByRole('button', { name: 'Drawing tools', exact: true }).click()
  await expect(audience.getByRole('toolbar', { name: 'Drawing tools' })).toHaveCount(0)
  await audience.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await expect(shell).toHaveAttribute('data-slide', '1')
  await audience.close()
})

test('ending a presentation with ink offers an annotated copy and leaves the source untouched', async ({ page }) => {
  const audience = await start(page)
  await draw(audience)
  await audience.keyboard.press('ArrowRight')
  await audience.keyboard.press('ArrowRight')
  await draw(audience, 'Highlighter (H)')
  await expect(paths(page)).toHaveCount(1)
  await audience.keyboard.press('Escape') // leaves the highlighter
  await audience.keyboard.press('Escape') // ends the presentation
  const dialog = page.getByTestId('ink-save-dialog')
  await expect(dialog).toContainText('2 slide(s)')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as HTML', exact: true }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/-annotated\.html$/)
  const html = await (await file.createReadStream()).toArray().then(chunks => Buffer.concat(chunks).toString('utf8'))
  const exported = await page.evaluate(source => {
    const slides = [...new DOMParser().parseFromString(source, 'text/html').querySelectorAll('svg[data-marpit-svg]')]
    return slides.map(slide => [...slide.querySelectorAll('[data-marpora-ink] path')].map(path => path.getAttribute('opacity')))
  }, html)
  expect(exported).toEqual([[null], [], ['0.35']])
  expect(html).not.toContain('PRIVATE INSTRUCTOR NOTE')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Markdown editor' })).not.toContainText('data-marpora-ink')
})

test('a presentation without ink ends without asking', async ({ page }) => {
  const audience = await start(page)
  await expect(audience.getByTestId('ink-surface')).toBeVisible()
  await audience.keyboard.press('Escape')
  await expect(page.getByTestId('presenter')).toHaveCount(0)
  await expect(page.getByTestId('ink-save-dialog')).toHaveCount(0)
})
