import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const platforms = JSON.parse(readFileSync('release/platforms.json', 'utf8')) as Array<{ id: string; installer: string }>
const latest = 'https://github.com/marpora/marpora/releases/latest'
const api = 'https://api.github.com/repos/marpora/marpora/releases/latest'

test('template gallery stays on one row and scrolls by buttons, keyboard and narrow layouts', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#templates h2')).toHaveText('Start with a template.')
  const gallery = page.locator('#template-gallery')
  const geometry = await gallery.locator('.template').evaluateAll(cards => cards.map(c => c.getBoundingClientRect().top))
  expect(Math.max(...geometry) - Math.min(...geometry)).toBeLessThan(1)
  await expect(page.getByRole('button', { name: 'Previous template', exact: true })).toBeDisabled()
  const start = await gallery.evaluate(el => el.scrollLeft)
  const distance = await gallery.evaluate(el => el.querySelector('.template')!.getBoundingClientRect().width + parseFloat(getComputedStyle(el).columnGap))
  await page.getByRole('button', { name: 'Next template', exact: true }).click()
  await expect.poll(() => gallery.evaluate(el => el.scrollLeft)).toBeCloseTo(start + distance, 0)
  await gallery.focus()
  // Let the first smooth scroll settle before testing the keyboard command.
  await expect(page.getByRole('button', { name: 'Previous template', exact: true })).toBeEnabled()
  await gallery.evaluate(el => el.scrollTo({ left: 0, behavior: 'instant' }))
  await expect(page.getByRole('button', { name: 'Previous template', exact: true })).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => gallery.evaluate(el => el.scrollLeft)).toBeCloseTo(start + distance, 0)
  await gallery.evaluate(el => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }))
  await expect(page.getByRole('button', { name: 'Next template', exact: true })).toBeDisabled()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await gallery.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
})

test('all four stable download links resolve a future release without rebuilding the website', async ({ page }) => {
  const version = '9.8.7'
  const assets = platforms.map(p => ({ name: p.installer.replace('{version}', version), state: 'uploaded', size: 1024,
    browser_download_url: `https://github.com/marpora/marpora/releases/download/v${version}/${p.installer.replace('{version}', version)}` }))
  await page.route(api, route => route.fulfill({ json: { tag_name: `v${version}`, draft: false, prerelease: false, assets } }))
  // Keep the browser on the landing page, while recording the installer navigation.
  await page.route('https://github.com/marpora/marpora/releases/download/**', route => route.fulfill({ status: 204 }))
  for (const [index, platform] of platforms.entries()) {
    const request = page.waitForRequest(assets[index]!.browser_download_url)
    const response = await page.goto(`/zh/download/${platform.id}/`, { waitUntil: 'commit' })
    expect(response?.headers()['content-security-policy']).toContain('connect-src https://api.github.com')
    await request
    await expect(page.locator('#download-fallback')).toHaveAttribute('href', assets[index]!.browser_download_url)
  }
})

test('rate limits and missing or untrusted assets leave a working latest-release fallback', async ({ page }) => {
  for (const response of [
    { status: 403, json: { message: 'Rate limit' } },
    { json: { tag_name: 'v9.8.7', assets: [] } },
    { json: { tag_name: 'v9.8.7', assets: [{ name: 'Marpora_9.8.7_aarch64.dmg', state: 'uploaded', size: 1234, browser_download_url: 'https://example.com/installer' }] } },
  ]) {
    await page.route(api, route => route.fulfill(response))
    await page.goto('/download/darwin-aarch64/')
    await expect(page.locator('#download-fallback')).toBeFocused()
    await expect(page.locator('#download-fallback')).toHaveAttribute('href', latest)
    await page.unroute(api)
  }
})

test('the homepage shows every built-in and opens its preview without replacing a draft', async ({ page }) => {
  await page.goto('/zh/')
  await expect(page.locator('#templates a.template')).toHaveCount(7)
  const href = await page.locator('#templates a.template').filter({ hasText: 'Lecture' }).getAttribute('href')
  const url = new URL(href!)
  await page.goto(url.pathname + url.search)
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Lecture', exact: true })).toBeVisible()
  await expect(page.getByTestId('template-counter')).toHaveText('1 / 7')
  await page.keyboard.press('Escape')
  await expect(page.frameLocator('iframe').locator('svg.current h1')).toHaveText('从一个想法开始')
})

test('browser language and document storage are independent between visitors', async ({ browser }) => {
  const first = await browser.newContext({ locale: 'zh-CN' })
  const second = await browser.newContext({ locale: 'en-US' })
  try {
    const a = await first.newPage(), b = await second.newPage()
    await a.goto('/app/')
    await expect(a.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await a.getByRole('button', { name: '源码', exact: true }).click()
    await a.getByRole('textbox', { name: 'Markdown 编辑器' }).fill('---\nmarp: true\n---\n# Private visitor A document')
    await expect(a.frameLocator('iframe').locator('svg.current h1')).toHaveText('Private visitor A document')
    await b.goto('/app/')
    await expect(b.locator('html')).toHaveAttribute('lang', 'en')
    await expect(b.frameLocator('iframe').locator('svg.current h1')).toHaveText('Start with an idea.')
    await expect(a.getByText('已保存到当前浏览器', { exact: true })).toBeVisible()
    await a.reload()
    await expect(a.frameLocator('iframe').locator('svg.current h1')).toHaveText('Private visitor A document')
    await b.reload()
    await expect(b.frameLocator('iframe').locator('svg.current h1')).toHaveText('Start with an idea.')
  } finally { await first.close(); await second.close() }
})
