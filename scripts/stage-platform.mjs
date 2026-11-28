import { mkdirSync, copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { releasePlatforms } from './platforms.mjs'
import { releaseMetadata } from './release.mjs'
import { verifyUpdate } from './update-signature.mjs'
const metadata = releaseMetadata(`v${JSON.parse(readFileSync('package.json','utf8')).version}`)
const platform = releasePlatforms(metadata.version).find(p => p.id === process.argv[2])
if (!platform) throw new Error('Unknown platform')
const base = resolve('src-tauri/target',platform.target,'release/bundle'), destination = resolve('release-assets')
mkdirSync(destination,{recursive:true})
const installerDirectory = platform.kind === 'dmg' ? 'dmg' : platform.kind === 'exe' ? 'nsis' : 'appimage'
const installer = resolve(base,installerDirectory,platform.installer)
if (!existsSync(installer)) throw new Error(`Missing installer ${installer}; found ${readdirSync(resolve(base,installerDirectory)).join(', ')}`)
copyFileSync(installer,resolve(destination,platform.installer))
const update = resolve(base,platform.updaterSource)
copyFileSync(update,resolve(destination,platform.updater))
verifyUpdate(readFileSync(update),readFileSync(update+'.sig','utf8'),metadata.publicKey,metadata.version)
copyFileSync(update+'.sig',resolve(destination,platform.updater+'.sig'))
console.log(`Staged ${platform.id}: ${platform.installer}, ${platform.updater}, signed update`)
