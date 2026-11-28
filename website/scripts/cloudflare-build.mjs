// Pin the CLI and Build Output helpers together until cf's format stabilizes.
// The site deploys assets only: there is no Worker code, storage or paid binding.
import { fileURLToPath } from 'node:url'
import { InputWorkerSchema, InputSettingsSchema } from '@cloudflare/config'
import { cleanBuildOutputDir, writeRootConfig, writeWorkerConfig, writeAssets, readBuildOutput } from '@cloudflare/build-output-utils'
import config from '../cloudflare.config.ts'
// The no-backend contract keeps visitor usage out of metered Workers/services.
const staticKeys = new Set(['name', 'compatibilityDate', 'assets', 'domains', 'observability', 'workersDev', 'previewUrls'])
if (Object.keys(config.worker).some(key => !staticKeys.has(key)) || config.worker.assets.runWorkerFirst) throw new Error('Website must remain static assets only, without a runtime or service bindings')
const root = fileURLToPath(new URL('../', import.meta.url))
await cleanBuildOutputDir(root)
await writeRootConfig(root, InputSettingsSchema.parse({ accountId: config.accountId }), { mode: 'production', isPreview: false })
await writeWorkerConfig({ root, config: InputWorkerSchema.parse(config.worker) })
await writeAssets({ root, sourceDirectory: fileURLToPath(new URL('../dist', import.meta.url)) })
const output = await readBuildOutput(root)
if (output.workers.default.bundleDir) throw new Error('Website must remain assets only')
console.log('Validated assets-only Cloudflare Build Output for marpora-website.')
