import { bindings, defineConfig, exports } from 'cf/config'
import * as entrypoint from './src/index.js' with { type: 'cf-worker' }

// Marpora Live: anonymous classroom responses. One Durable Object per session.
// No accounts, analytics or other storage. The account ID is public routing
// metadata, not a secret.
export default defineConfig({
  accountId: '589fb60e0d07fa4315438d0314dcea14',
  worker: {
    name: 'marpora-live',
    entrypoint,
    compatibilityDate: '2026-09-30',
    workersDev: true,
    previewUrls: false,
    domains: ['live.marpora.com'],
    exports: {
      LiveSession: exports.durableObject({ storage: 'sqlite' }),
    },
    env: {
      SESSIONS: bindings.durableObject({ worker: 'marpora-live', exportName: 'LiveSession' }),
    },
    observability: { enabled: false },
  },
})
