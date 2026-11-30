import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'

test('UIC and Lecture match the reference typography and keep nested details readable', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  await page.getByRole('button', { name: 'Editor and preview', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Markdown editor' })
  for (const theme of ['uic-cs', 'marpora-lecture']) {
    await editor.fill(`---
marp: true
theme: ${theme}
paginate: true
---
## Why learning OS kernel interesting?

- Understanding the Foundations of Computing
- Hands-On with Core Systems Concepts
  - Process scheduling, virtual memory, file systems, interrupts and syscalls, concurrency and synchronization, …
- Performance and Optimization
- You Can Build or Change the System
- It Powers Everything
`)
    const surface = page.getByTitle('Marp slide preview')
    const frame = surface.contentFrame()
    await expect(frame.locator('svg.current h2')).toHaveText('Why learning OS kernel interesting?')
    await expect.poll(() => frame.locator('svg.current section').evaluate(section => getComputedStyle(section).fontSize)).toBe('32px')
    const metrics = await frame.locator('svg.current section').evaluate(section => {
      const title = section.querySelector('h2')!, list = section.querySelector('ul')!, nested = list.querySelector('ul')!
      return { title: getComputedStyle(title).fontSize, top: getComputedStyle(section).paddingTop,
        marker: getComputedStyle(list).listStyleType, nested: getComputedStyle(nested).listStyleType,
        overflow: section.scrollHeight > section.clientHeight || section.scrollWidth > section.clientWidth }
    })
    expect(metrics).toEqual({ title: '52px', top: '120px', marker: 'none', nested: 'disc', overflow: false })
    await surface.evaluate(element => Object.assign((element as HTMLElement).style, { width: '1280px', height: '720px', position: 'fixed', left: '0', top: '0', zIndex: '999' }))
    mkdirSync('output/templates', { recursive: true })
    await surface.screenshot({ path: `output/templates/${theme}-reference-after.png` })
    await surface.evaluate(element => element.removeAttribute('style'))
  }
})
