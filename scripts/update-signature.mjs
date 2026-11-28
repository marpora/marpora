import { createHash, createPublicKey, verify } from 'node:crypto'
// Minisign verification, matching minisign-verify used by the Tauri updater.
// Verify both the artifact signature and the signed trusted comment/version.
export function verifyUpdate(bytes, encodedSignature, encodedPublicKey, version) {
  const pub = Buffer.from(encodedPublicKey.trim(), 'base64').toString('utf8').trim().split(/\r?\n/)
  const lines = Buffer.from(encodedSignature.trim(), 'base64').toString('utf8').trim().split(/\r?\n/)
  if (pub.length !== 2 || lines.length !== 4 || !lines[2].startsWith('trusted comment: ')) throw new Error('Invalid updater signature encoding')
  const key = Buffer.from(pub[1], 'base64'), signature = Buffer.from(lines[1], 'base64'), global = Buffer.from(lines[3], 'base64')
  if (key.length !== 42 || key.subarray(0,2).toString() !== 'Ed' || signature.length !== 74 || signature.subarray(0,2).toString() !== 'ED' || global.length !== 64 || !key.subarray(2,10).equals(signature.subarray(2,10))) throw new Error('Invalid updater signature algorithm/key')
  const publicKey = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100','hex'), key.subarray(10)]), format: 'der', type: 'spki' })
  const sig = signature.subarray(10), comment = lines[2].slice('trusted comment: '.length)
  if (!verify(null, createHash('blake2b512').update(bytes).digest(), publicKey, sig) || !verify(null, Buffer.concat([sig, Buffer.from(comment)]), publicKey, global)) throw new Error('Updater signature verification failed')
  if (!comment.split('\t').includes(`version:${version}`)) throw new Error('Updater signed version does not match release')
  return true
}
