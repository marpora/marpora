import { defineConfig } from '@playwright/test'
import base from './playwright.config'
export default defineConfig({
  ...base,
  testDir: './tests/web',
  use: { ...base.use, baseURL: process.env.MARPORA_WEB_TEST_URL || 'http://127.0.0.1:4174/app/' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit', launchOptions: {} } },
  ],
  webServer: process.env.MARPORA_WEB_TEST_URL ? undefined : { command: 'npm --prefix website run preview', url: 'http://127.0.0.1:4174/app/', reuseExistingServer: !process.env.CI },
})
