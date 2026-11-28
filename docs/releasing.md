# Releases

Main pushes and manual branch runs build desktop installers as three-day Actions artifacts. Pushing a version tag such as `v0.3.2` also publishes the installers to a persistent GitHub Release. No personal access token is needed: only the release job receives `contents: write` via `GITHUB_TOKEN`.

## Publish a version

1. Synchronize the version in `package.json`, `package-lock.json` (root and root package), `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (the `marpora` package) and `src-tauri/tauri.conf.json`.
2. Add optional release notes at `docs/releases/vX.Y.Z.md`. Without that file, the workflow combines the standard installation note with GitHub-generated change notes.
3. Run the normal project checks, `npm run test:release` and `node scripts/release.mjs check vX.Y.Z`.
4. Commit and push the release commit, then push an annotated tag pointing at it:

```sh
git tag -a vX.Y.Z -m "Marpora vX.Y.Z"
git push origin vX.Y.Z
```

The tag must match every version manifest. `release/platforms.json` supplies the four native CI targets and website downloads. Builds run shared tests, verify package signatures and launch the shipped app/installer. CI requires the encrypted updater key and password in repository Actions secrets (see [signing and recovery](updates.md)).

The dependent release job requires every platform. It verifies signed update bytes and signed version, generates `latest.json` and `SHA256SUMS.txt`, uploads all twelve assets to a draft, then verifies their names, sizes and GitHub SHA-256 digests before publishing. A failed target cannot produce a partial public release.

Tags with a prerelease suffix, such as `v0.4.0-beta.1`, are published as prereleases and do not replace the latest stable version. Publishing an already complete release with the exact same files is a no-op. Public release binaries are never overwritten automatically; if a rebuilt package differs, the job fails rather than replacing it. To retry an upload, rerun only the failed release job so the verified build artifacts are reused. Existing draft notes are preserved.

Current macOS builds are ad-hoc signed without Apple Developer ID signing or notarization; Windows builds have no paid Authenticode certificate. Update signing is cryptographic integrity verification, separate from OS publisher trust. The native smoke suite checks package startup; hardware projector and broad Linux distribution coverage remain manual.

After publishing, build and deploy `website/` to Cloudflare, verify both languages and all four download URLs, then download and verify the published checksums/signatures. Keep website links on the previous version until all assets are public.

Consumers can verify downloads with:

```sh
shasum -a 256 -c SHA256SUMS.txt
```
