import { defineConfig } from 'cf/config'

export default defineConfig({
  accountId: '589fb60e0d07fa4315438d0314dcea14',
  worker: {
    name: 'marpora-website',
    compatibilityDate: '2026-11-28',
    workersDev: true,
    previewUrls: false,
    domains: ['marpora.com', 'www.marpora.com'],
    assets: { htmlHandling: 'auto-trailing-slash', notFoundHandling: '404-page' },
    observability: { enabled: false },
  },
})
