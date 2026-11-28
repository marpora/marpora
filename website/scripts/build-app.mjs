import { cp, stat, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
const repo = fileURLToPath(new URL('../../', import.meta.url))
for (const args of [['scripts/sync-pdf-assets.mjs'], ['node_modules/vite/bin/vite.js', 'build', '--mode', 'web', '--base', '/app/', '--outDir', 'dist-web']]) {
  const result = spawnSync(process.execPath, args, { cwd: repo, stdio: 'inherit' })
  if (result.status !== 0) throw new Error('Online editor build failed')
}
const source = resolve(repo, 'dist-web')
async function verify(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) await verify(path)
    else if ((await stat(path)).size > 25 * 1024 * 1024) throw new Error(`Static asset exceeds Cloudflare's per-file limit: ${path}`)
  }
}
await verify(source)
await cp(source, resolve(repo, 'website/dist/app'), { recursive: true })
console.log('Copied the shared browser editor to /app/; no server runtime or storage bindings.')
