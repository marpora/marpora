import { defineConfig } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'

// Used by `cf build` / `cf deploy` to bundle the Worker. Tests and the local
// rehearsal server run the source directly with Miniflare (scripts/dev.mjs).
export default defineConfig({ plugins: [cloudflare()] })
