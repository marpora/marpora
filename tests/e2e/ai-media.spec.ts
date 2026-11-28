import { expect, test, type Page } from '@playwright/test'
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGZ8AAAAASUVORK5CYII='
async function source(page: Page, text: string) {
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Markdown editor' })
  await editor.fill(text); return editor
}
async function pasteImage(page: Page) {
  await page.getByRole('textbox', { name: 'Markdown editor' }).evaluate((element, png) => {
    const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0))
    const data = new DataTransfer(); data.items.add(new File([bytes], 'pixel.png', { type: 'image/png' }))
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, pixel)
}
test('pasted images render, layout stays portable and insertion has one undo step', async ({ page }) => {
  await page.goto('/')
  const editor = await source(page, '---\nmarp: true\n---\n# Images\n')
  await page.keyboard.press(`${mod}+End`)
  await pasteImage(page)
  await expect(editor).toContainText('data:image/png;base64,')
  await page.getByRole('button', { name: 'Editor and preview', exact: true }).click()
  await expect(page.frameLocator('iframe').locator('img')).toHaveAttribute('src', /^data:image\/png/)
  await editor.focus(); await page.keyboard.press(`${mod}+z`)
  await expect(editor).not.toContainText('data:image')
  await editor.fill('# Layout\n\n![original](assets/photo.png "keep title")')
  await page.keyboard.press(`${mod}+End`)
  await page.getByRole('button', { name: 'Media', exact: true }).click()
  await page.getByLabel('Image description', { exact: true }).fill('A clear diagram')
  await page.getByLabel('Width (px)', { exact: true }).fill('640')
  await page.getByRole('button', { name: 'Apply to image', exact: true }).click()
  await expect(editor).toContainText('![width:640px A clear diagram](assets/photo.png "keep title")')
  await page.getByRole('button', { name: 'Focus mode', exact: true }).click()
  await expect(page.locator('.toolbar')).toBeHidden()
  await expect(page.locator('.tab-strip')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('.toolbar')).toBeVisible()
  expect((await page.locator('.toolbar').boundingBox())!.height).toBeLessThanOrEqual(46)
})

test('dragging an image inserts Markdown and choosing a video produces native HTML controls', async ({ page }) => {
  await page.goto('/')
  const editor = await source(page, '# Drop here\n')
  await editor.evaluate((element, png) => {
    const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], 'image.png', { type: 'image/png' }))
    element.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
  }, pixel)
  await expect(editor).toContainText('data:image/png')
  await page.getByRole('button', { name: 'Media', exact: true }).click()
  await page.locator('.media-panel input[type=file]').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('test video bytes') })
  await expect(editor).toContainText('<video controls preload="metadata" playsinline src="data:video/mp4;')
  await page.getByRole('button', { name: 'Editor and preview', exact: true }).click()
  await expect(page.frameLocator('iframe').locator('video')).toHaveAttribute('controls', '')
})

async function nativeMock(page: Page) {
  await page.addInitScript(() => {
    const w = window as any
    w.isTauri = true
    w.fakeDisk = '# Initial file\n'
    const document = () => ({ path: '/workspace/deck.md', text: w.fakeDisk, lineEnding: 'lf', bom: false, kind: 'markdown' })
    let eventId = 0
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback: () => ++eventId,
      invoke: async (cmd: string, args: any) => {
        if (cmd === 'document_stamp') return w.fakeDisk
        if (cmd === 'open_document' || cmd === 'read_document' || cmd === 'create_workspace_document') return document()
        if (cmd === 'open_folder' || cmd === 'reopen_folder') return { path: '/workspace', name: 'Workspace' }
        if (cmd === 'recent_folders') return [{ path: '/workspace', name: 'Workspace' }]
        if (cmd === 'list_folder') return [{ path: '/workspace/deck.md', name: 'deck.md', directory: false }]
        if (cmd === 'save_asset') { w.lastAsset = args; await new Promise(resolve => setTimeout(resolve, 250)); return 'assets/pasted.png' }
        if (cmd === 'read_resource') return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGZ8AAAAASUVORK5CYII='
        if (cmd === 'plugin:event|listen') return ++eventId
        return null
      },
    }
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} }
  })
}

test('AI disk changes reload clean files and preserve unsaved human edits on conflicts', async ({ page }) => {
  await nativeMock(page); await page.goto('/')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Markdown editor' })
  await expect(editor).toContainText('Initial file')
  await page.evaluate(() => { (window as any).fakeDisk = '# AI revision\n'; window.dispatchEvent(new Event('focus')) })
  await expect(editor).toContainText('AI revision')
  await editor.fill('# Human unsaved revision')
  await page.evaluate(() => { (window as any).fakeDisk = '# Another AI revision\n'; window.dispatchEvent(new Event('focus')) })
  await expect(page.getByRole('button', { name: 'Load disk version', exact: true })).toBeVisible()
  await expect(editor).toContainText('Human unsaved revision')
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click()
  await expect(editor).toContainText('Human unsaved revision')
  await page.evaluate(() => { (window as any).fakeDisk = '# Final AI revision\n'; window.dispatchEvent(new Event('focus')) })
  await page.getByRole('button', { name: 'Load disk version', exact: true }).click()
  await expect(editor).toContainText('Final AI revision')
})

test('desktop paste writes a relative asset and maps insertion when typing continues', async ({ page }) => {
  await nativeMock(page); await page.goto('/')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Markdown editor' })
  await editor.focus(); await page.keyboard.press(`${mod}+End`)
  await pasteImage(page)
  await page.keyboard.insertText('Human text while saving')
  await expect(editor).toContainText('assets/pasted.png')
  await expect(editor).toContainText('Human text while saving')
  const asset = await page.evaluate(() => (window as any).lastAsset)
  expect(asset.documentPath).toBe('/workspace/deck.md'); expect(asset.kind).toBe('image/png')
})

test('capture the original Orbit deck in the compact editor', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Templates', exact: true }).click()
  await page.getByRole('button', { name: 'Create presentation', exact: true }).click()
  await expect(page.locator('.mp-live')).toBeVisible()
  await expect(page.getByTestId('slide-counter')).toHaveText('1/7')
  await page.getByRole('button', { name: 'Editor and preview', exact: true }).click()
  await page.screenshot({ path: 'docs/screenshots/ai-workspace.png' })
  await page.screenshot({ path: 'docs/screenshots/ai-workspace-detail.png', clip: { x: 0, y: 310, width: 1440, height: 470 } })
})
