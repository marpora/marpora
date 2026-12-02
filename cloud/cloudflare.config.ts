import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './src/index.js' with { type: 'cf-worker' }

// Marpora Cloud: teacher accounts (email sign-in codes) and classroom records.
// The account and database IDs are routing metadata, not secrets. Secrets
// (CODE_SECRET, RESEND_API_KEY) come from .secrets.env at deploy time; see
// README.md.
export const databaseId = 'd73fe3ee-48aa-4480-bc14-c145fba5ffbd'

export default defineConfig({
  accountId: '589fb60e0d07fa4315438d0314dcea14',
  worker: {
    name: 'marpora-cloud',
    entrypoint,
    compatibilityDate: '2026-09-30',
    workersDev: true,
    previewUrls: false,
    domains: ['api.marpora.com'],
    env: {
      DB: bindings.d1({ name: 'marpora', id: databaseId }),
      // Per client address on the sign-in endpoints; approximate and per location.
      LIMITER: bindings.rateLimit({ namespace: '1001', simple: { limit: 10, period: 60 } }),
      CODE_SECRET: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
    },
    observability: { enabled: false },
  },
})
