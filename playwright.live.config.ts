import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

// Live classroom end to end: the local live service (Miniflare) plus the browser
// editor pointed at it. Run with `npm run test:live`.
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
    { command: 'npm --prefix live run dev', url: 'http://127.0.0.1:8787/healthz', reuseExistingServer: !process.env.CI },
    { command: 'node scripts/sync-pdf-assets.mjs && vite --host 127.0.0.1 --port 1430 --strictPort', url: 'http://127.0.0.1:1430', reuseExistingServer: !process.env.CI, env: { VITE_MARPORA_LIVE_URL: 'http://127.0.0.1:8787' } },
  ],
})
