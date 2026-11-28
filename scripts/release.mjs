import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, lstatSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { releasePlatforms } from './platforms.mjs'
import { verifyUpdate } from './update-signature.mjs'

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export function releaseMetadata(tag, root = projectRoot) {
  const version = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version) || tag !== `v${version}`) throw new Error(`Tag ${tag} must match package version v${version}`)
  const tauri = JSON.parse(readFileSync(resolve(root, 'src-tauri/tauri.conf.json'), 'utf8')).version
  const cargo = readFileSync(resolve(root, 'src-tauri/Cargo.toml'), 'utf8').split(/^\[/m).find(section => section.startsWith('package]'))?.match(/^version\s*=\s*"([^"]+)"/m)?.[1]
  const cargoLock = readFileSync(resolve(root, 'src-tauri/Cargo.lock'), 'utf8').split('[[package]]').find(section => /^name\s*=\s*"marpora"/m.test(section))?.match(/^version\s*=\s*"([^"]+)"/m)?.[1]
  const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'))
  if ([tauri, cargo, cargoLock, lock.version, lock.packages?.['']?.version].some(value => value !== version)) throw new Error('Package, lockfile, Cargo and Tauri versions must agree')
  const platforms = releasePlatforms(version, root)
  const names = [...new Set(platforms.flatMap(p => [p.installer, p.updater, `${p.updater}.sig`])), 'latest.json', 'SHA256SUMS.txt']
  const notesPath = resolve(root, `docs/releases/${tag}.md`)
  return { tag, version, prerelease: version.includes('-'), names, platforms, publicKey: readFileSync(resolve(root, 'src-tauri/updater.pub'), 'utf8').trim(), notes: readFileSync(existsSync(notesPath) ? notesPath : resolve(root, 'docs/releases/default.md'), 'utf8') }

}

export function prepareAssets(metadata, directory, repository = 'marpora/marpora') {
  const read = name => {
    const path = resolve(directory, name)
    if (!lstatSync(path).isFile()) throw new Error(`Expected regular release asset: ${name}`)
    return readFileSync(path)
  }
  const manifest = { version: metadata.version, notes: metadata.notes, platforms: {} }
  for (const platform of metadata.platforms) {
    const installer = read(platform.installer)
    const valid = platform.kind === 'dmg' ? installer.length >= 512 && installer.subarray(-512, -508).toString() === 'koly'
      : platform.kind === 'exe' ? installer.length >= 512 && installer.subarray(0, 2).toString() === 'MZ'
      : installer.length >= 512 && installer.subarray(0, 4).equals(Buffer.from([127, 69, 76, 70]))
    if (!valid) throw new Error(`Invalid ${platform.kind} installer: ${platform.installer}`)
    const bytes = read(platform.updater), signature = read(`${platform.updater}.sig`).toString().trim()
    verifyUpdate(bytes, signature, metadata.publicKey, metadata.version)
    manifest.platforms[platform.id] = { signature, url: `https://github.com/${repository}/releases/download/${metadata.tag}/${platform.updater}` }
  }
  writeFileSync(resolve(directory, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n')
  const files = metadata.names.filter(name => name !== 'SHA256SUMS.txt').map(name => {
    const bytes = read(name)
    return { name, path: resolve(directory, name), size: bytes.length, digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}` }
  })
  const path = resolve(directory, 'SHA256SUMS.txt')
  const bytes = Buffer.from(files.map(file => `${file.digest.slice(7)}  ${file.name}`).join('\n') + '\n')
  writeFileSync(path, bytes)
  return [...files, { name: 'SHA256SUMS.txt', path, size: bytes.length, digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}` }]
}

function gh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8', env: process.env })
  if (result.error) throw result.error
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}
function checked(run, args) {
  const result = run(args)
  if (result.status !== 0) throw new Error(result.stderr || `GitHub CLI failed: ${args.slice(0, 2).join(' ')}`)
  return result.stdout
}
export function verifyAssets(release, files) {
  for (const file of files) {
    const asset = release.assets?.find(asset => asset.name === file.name)
    if (!asset || asset.state !== 'uploaded' || asset.size !== file.size || asset.digest !== file.digest) throw new Error(`Release asset does not match verified build: ${file.name}`)
  }
}
export function publishRelease({ tag, repository, directory, root = projectRoot, run = gh }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '')) throw new Error('Set GH_REPO to owner/repository')
  const metadata = releaseMetadata(tag, root)
  const files = prepareAssets(metadata, directory, repository)
  const viewArgs = ['release', 'view', tag, '--repo', repository, '--json', 'databaseId,isDraft,url']
  const existing = run(viewArgs)
  let summary
  if (existing.status === 0) summary = JSON.parse(existing.stdout)
  else if (!/release not found|HTTP 404/i.test(existing.stderr)) throw new Error(existing.stderr || 'Could not check existing release')
  const readRelease = id => {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid GitHub release ID')
    // GitHub's /releases/tags endpoint excludes drafts. Resolve their ID with
    // gh release view, then read assets through the authenticated ID endpoint.
    return JSON.parse(checked(run, ['api', `repos/${repository}/releases/${id}`]))
  }
  if (summary && !summary.isDraft) {
    // Published binaries are immutable here: a rerun must never silently replace them.
    verifyAssets(readRelease(summary.databaseId), files)
    return summary.url
  }
  if (!summary) {
    const specific = resolve(root, `docs/releases/${tag}.md`)
    const notes = existsSync(specific) ? specific : resolve(root, 'docs/releases/default.md')
    const args = ['release', 'create', tag, '--repo', repository, '--verify-tag', '--draft', '--title', `Marpora ${tag}`, '--notes-file', notes]
    if (!existsSync(specific)) args.push('--generate-notes')
    if (metadata.prerelease) args.push('--prerelease')
    checked(run, args)
    summary = JSON.parse(checked(run, viewArgs))
  }
  checked(run, ['release', 'upload', tag, '--repo', repository, ...files.map(file => file.path), '--clobber'])
  // All assets must have the expected names, sizes and GitHub SHA-256 digests
  // before the draft becomes publicly downloadable.
  verifyAssets(readRelease(summary.databaseId), files)
  checked(run, ['release', 'edit', tag, '--repo', repository, '--draft=false', `--prerelease=${metadata.prerelease}`, metadata.prerelease ? '--latest=false' : '--latest=true'])
  return `https://github.com/${repository}/releases/tag/${tag}`
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [operation, tag, directory] = process.argv.slice(2)
    if (operation === 'check') console.log(JSON.stringify(releaseMetadata(tag)))
    else if (operation === 'publish') console.log(publishRelease({ tag, directory: resolve(directory || 'release-assets'), repository: process.env.GH_REPO }))
    else throw new Error('Usage: node scripts/release.mjs check|publish vX.Y.Z [asset-directory]')
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
