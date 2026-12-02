import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

// Live classroom end to end: the local live service (Miniflare) plus the browser
// editor pointed at it. Run with `npm run test:live`. To rehearse against a
// deployed service instead, set MARPORA_LIVE_TARGET (e.g. https://live.marpora.com).
// The record then goes to a throwaway local Marpora Cloud (in memory, signed in
// with a fixed test token) and is read back in session history.
const target = process.env.MARPORA_LIVE_TARGET || 'http://127.0.0.1:8787'
const local = !process.env.MARPORA_LIVE_TARGET
export const cloudUrl = 'http://127.0.0.1:8798'
export const cloudToken = 'e2e-test-token-0123456789abcdefghijklmnopq'
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export default defineConfig({
  testDir: './tests/live',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:1430',
    viewport: { width: 1440, height: 960 },
    launchOptions: existsSync(chrome) ? { executablePath: chrome } : {},
    screenshot: 'only-on-failure',
  },
  webServer: [
    ...(local ? [{ command: 'npm --prefix live run dev', url: 'http://127.0.0.1:8787/healthz', reuseExistingServer: !process.env.CI }] : []),
    { command: 'npm --prefix cloud run dev', url: `${cloudUrl}/healthz`, reuseExistingServer: false, env: { PORT: '8798', MARPORA_DEV_MEMORY: '1', MARPORA_DEV_TOKEN: cloudToken, MARPORA_DEV_ORIGINS: 'http://127.0.0.1:1430' } },
    // Never reuse the editor server when targeting a deployed service: a running one may point elsewhere.
    { command: 'node scripts/sync-pdf-assets.mjs && vite --host 127.0.0.1 --port 1430 --strictPort', url: 'http://127.0.0.1:1430', reuseExistingServer: false, env: { VITE_MARPORA_LIVE_URL: target, VITE_MARPORA_CLOUD_URL: cloudUrl } },
  ],
})
