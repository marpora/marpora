import { expect, test, type Page } from '@playwright/test'
async function mock(page: Page, cancelSave = false) {
  await page.addInitScript(({ cancelSave }) => {
    const w = window as any; w.isTauri = true; w.updateCalls = []; let id = 0
    const callbacks: Record<number, Function> = {}, listeners: Record<string, number> = {};
    w.emitNative = (event: string, payload: any) => callbacks[listeners[event]]?.({ event, payload }); w.cancelSave = cancelSave
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback: (callback: Function) => { callbacks[++id] = callback; return id },
      invoke: async (command: string, args: any) => {
        if (command === 'updater_status') return { supported: true, version: '0.6.0' }
        if (command === 'check_update') return { version: '0.7.0', currentVersion: '0.6.0', notes: '<script>bad()</script> Plain release notes' }
        if (command === 'download_update' || command === 'install_update') { if (command === 'install_update') w.draftsAtInstall = localStorage.getItem('marpora.session.v2'); w.updateCalls.push(command); return null }
        if (command === 'save_document') { w.updateCalls.push({ command, ...args }); return w.cancelSave ? null : `/workspace/${w.updateCalls.length}.md` }
        if (command === 'plugin:event|listen') { listeners[args.event] = args.handler; return ++id }
        return null
      },
    }
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} }
  }, { cancelSave })
}
async function download(page: Page) {
  await expect(page.getByRole('button', { name: 'Review update' })).toBeVisible()
  await page.getByRole('button', { name: 'Review update' }).click()
  await expect(page.locator('.update-notes')).toContainText('<script>bad()</script>')
  await expect(page.locator('.update-notes script')).toHaveCount(0)
  await page.getByRole('button', { name: 'Download update', exact: true }).click()
}
test('update saves every dirty tab before native installation', async ({ page }) => {
  await mock(page); await page.goto('/')
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  await page.getByRole('textbox', { name: 'Markdown editor' }).fill('# First unsaved')
  await page.getByRole('button', { name: 'New document', exact: true }).click()
  await page.getByRole('textbox', { name: 'Markdown editor' }).fill('# Second unsaved')
  await download(page)
  await page.evaluate(() => localStorage.setItem('marpora.session.v2', 'stale recovery snapshot'))
  await page.getByRole('button', { name: 'Save all and update', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).updateCalls.at(-1))).toBe('install_update')
  const calls = await page.evaluate(() => (window as any).updateCalls)
  expect(calls.filter((c: any) => c.command === 'save_document').map((c: any) => c.text)).toEqual(['# First unsaved', '# Second unsaved'])
  expect(calls.map((c: any) => typeof c === 'string' ? c : c.command)).toEqual(['download_update','save_document','save_document','install_update'])
  await expect(page.locator('.app-shell')).toHaveAttribute('inert','')
  expect(await page.evaluate(() => (window as any).draftsAtInstall)).toBeNull()
})
test('canceling native save blocks installation and allows retry', async ({ page }) => {
  await mock(page, true); await page.goto('/')
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  await page.getByRole('textbox', { name: 'Markdown editor' }).fill('# Keep this draft')
  await download(page); await page.getByRole('button', { name: 'Save all and update', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save all and update', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => (window as any).updateCalls)).not.toContain('install_update')
  await page.evaluate(() => { (window as any).cancelSave = false })
  await page.getByRole('button', { name: 'Save all and update', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).updateCalls.at(-1))).toBe('install_update')
})
test('automatic checks can be disabled and manual checks remain available', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('marpora.preferences.v1', JSON.stringify({ autoUpdates: false, language: 'en' })))
  await mock(page); await page.goto('/')
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Automatically check for updates' })).not.toBeChecked()
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click()
  await expect(page.locator('.update-notes')).toContainText('Plain release notes')
})

test('native file drops cannot change documents while reviewing an update', async ({ page }) => {
  await mock(page); await page.goto('/'); await download(page)
  const count = await page.getByRole('tab').count()
  await page.evaluate(() => (window as any).emitNative('document-dropped', {path:'/workspace/dropped.md',text:'# Dropped',kind:'markdown',lineEnding:'lf',bom:false}))
  await expect(page.getByRole('tab')).toHaveCount(count)
  await expect(page.locator('.update-dialog')).toBeVisible()
})
