import { expect, test, type Page, type Route } from '@playwright/test'

// Desktop sign-in against a stand-in for api.marpora.com. The service's own
// rules are tested in cloud/test; this covers the dialog, the keychain hand-off
// and restoring the account on the next launch.

async function desktopWithKeychain(page: Page) {
  await page.addInitScript(() => {
    const w = window as any
    w.isTauri = true
    let eventId = 0
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback: () => ++eventId,
      invoke: async (cmd: string, args: any) => {
        const stored = () => sessionStorage.getItem('test.keychain')
        if (cmd === 'account_token_get') { w.keychainReads = (w.keychainReads || 0) + 1; return stored() }
        if (cmd === 'account_token_set') { sessionStorage.setItem('test.keychain', args.token); return null }
        if (cmd === 'account_token_delete') { sessionStorage.removeItem('test.keychain'); return null }
        if (cmd === 'plugin:event|listen') return ++eventId
        return null
      },
    }
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} }
  })
}

const token = 'T'.repeat(43)
function fakeCloud(page: Page) {
  const calls: { method: string; path: string; body: any }[] = []
  let signedIn = false
  return page.route('https://api.marpora.com/**', async (route: Route) => {
    const request = route.request()
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const path = new URL(request.url()).pathname
    const body = request.postData() ? JSON.parse(request.postData()!) : null
    calls.push({ method: request.method(), path, body })
    const reply = (status: number, json?: unknown) => route.fulfill({ status, headers, contentType: 'application/json', body: json === undefined ? '' : JSON.stringify(json) })
    if (path === '/v1/auth/code') return reply(202, { ok: true })
    if (path === '/v1/auth/verify') {
      if (body.code !== '123456') return reply(400, { error: 'invalid_code' })
      signedIn = true
      return reply(200, { token, email: body.email.trim().toLowerCase(), expiresAt: '2027-03-01T00:00:00.000Z' })
    }
    const authorized = request.headers().authorization === `Bearer ${token}` && signedIn
    if (!authorized) return reply(401, { error: 'unauthorized' })
    if (path === '/v1/me') return reply(200, { email: 'teacher@example.edu', createdAt: '2026-12-02T00:00:00.000Z', devices: [
      { id: 'd-current', name: 'Mac · Marpora', createdAt: '2026-12-02T00:00:00.000Z', lastUsedAt: '2026-12-02T10:00:00.000Z', expiresAt: '2027-03-01T00:00:00.000Z', current: true },
      { id: 'd-other', name: 'Windows · Marpora', createdAt: '2026-11-02T00:00:00.000Z', lastUsedAt: '2026-11-20T10:00:00.000Z', expiresAt: '2027-02-01T00:00:00.000Z', current: false },
    ] })
    if (path === '/v1/auth/logout') { signedIn = false; return reply(204) }
    if (path === '/v1/me/devices/d-other') return reply(204)
    return reply(404, { error: 'not_found' })
  }).then(() => calls)
}

test('a teacher signs in with an emailed code, stays signed in and signs out', async ({ page }) => {
  await desktopWithKeychain(page)
  const calls = await fakeCloud(page)
  await page.goto('/')
  expect(await page.evaluate(() => (window as any).keychainReads || 0)).toBe(0)

  await page.getByRole('button', { name: 'Preferences' }).click()
  await page.getByTestId('account-button').click()
  const dialog = page.getByTestId('account-dialog')
  await dialog.getByLabel('Email').fill('Teacher@Example.edu')
  await dialog.getByLabel('Invite code (first sign-in only)').fill('ABCD-EFGH-JKMN')
  await dialog.getByRole('button', { name: 'Send code' }).click()
  await expect(dialog.getByText('If Teacher@Example.edu can sign in, a 6-digit code is on its way.')).toBeVisible()
  expect(calls.at(-1)).toMatchObject({ path: '/v1/auth/code', body: { email: 'Teacher@Example.edu', invite: 'ABCD-EFGH-JKMN', language: 'en' } })
  await expect(dialog.getByRole('button', { name: /Send again \(\d+s\)/ })).toBeDisabled()
  await dialog.screenshot({ path: 'test-results/account-code.png' })

  await dialog.getByLabel('6-digit code').fill('000000')
  await dialog.getByRole('button', { name: 'Sign in' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('That code is wrong or has expired. Send a new one if needed.')
  await dialog.getByLabel('6-digit code').fill('123456')
  await dialog.getByRole('button', { name: 'Sign in' }).click()
  await expect(dialog.getByText('Signed in as teacher@example.edu.')).toBeVisible()
  expect(calls.find(call => call.path === '/v1/auth/verify' && call.body.code === '123456')?.body.device).toMatch(/ · Marpora$/)
  expect(await page.evaluate(() => sessionStorage.getItem('test.keychain'))).toBe(token)
  expect(await page.evaluate(() => JSON.stringify(localStorage)).then(text => text.includes(token))).toBe(false)
  const devices = dialog.getByTestId('account-devices')
  await expect(devices).toContainText('Mac · Marpora · this device')
  await dialog.screenshot({ path: 'test-results/account-signed-in.png' })
  await devices.getByRole('button', { name: 'Sign out' }).click()
  await expect(devices.getByRole('button', { name: 'Sign out' })).toBeEnabled()
  expect(calls.some(call => call.method === 'DELETE' && call.path === '/v1/me/devices/d-other')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  // The next launch restores the account from the keychain.
  await page.reload()
  await page.getByRole('button', { name: 'Preferences' }).click()
  await expect(page.getByTestId('account-button')).toHaveText('teacher@example.edu')
  await page.getByTestId('account-button').click()
  await page.getByTestId('account-dialog').getByRole('button', { name: 'Sign out', exact: true }).last().click()
  await expect(page.getByTestId('account-dialog').getByLabel('Email')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('test.keychain'))).toBeNull()
  expect(calls.some(call => call.path === '/v1/auth/logout')).toBe(true)
})
