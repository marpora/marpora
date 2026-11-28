import { defineConfig } from '@playwright/test'
import base from './playwright.config'
export default defineConfig({
  ...base,
  testMatch: ['**/updates.spec.ts', '**/ai-media.spec.ts', '**/interaction.spec.ts', '**/presenter.spec.ts', '**/templates.spec.ts'],
  projects: [
    { name: 'chromium', use: { ...base.use, browserName: 'chromium' } },
    { name: 'webkit', use: { ...base.use, browserName: 'webkit', launchOptions: {} } },
  ],
})
