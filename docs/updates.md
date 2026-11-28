# Desktop releases and updates

All platforms use the same Svelte editor and Rust/Tauri commands. OS differences live in `src-tauri/tauri.{macos,windows,linux}.conf.json`, Tauri's updater implementation and the build/smoke-test adapters. Add supported targets in `release/platforms.json`; do not fork editor logic.

GitHub Actions builds four targets on native runners. Every target runs frontend, CLI, release and Rust tests, then signs updater packages and launches the shipped app. Only a successful tag build publishes a release. `scripts/release.mjs` checks all required installers, cryptographic signatures, signed version, checksums and GitHub asset digests before making the draft public. Published assets are immutable on rerun. Stable releases update `releases/latest/download/latest.json`; prereleases do not replace stable releases.

## Signing and recovery

`src-tauri/updater.pub` is public. Its value must match `plugins.updater.pubkey`. The private key is password encrypted; CI reads `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` from GitHub Actions secrets. Never commit either value or print them in logs.

The maintainer's encrypted key is stored at `~/.config/marpora/updater/marpora.key`, mode 0600. Its password is stored in macOS Keychain under service `com.marpora.updater.signing`, account `release-key`. Back up both securely and separately. GitHub cannot reveal an existing Actions secret. Losing the key prevents trusted automatic updates to existing installations: ship a new manual installer with a new public key instead of silently replacing it.

For a local signed build, retrieve the password into subprocess environment variables and supply the private key via `TAURI_SIGNING_PRIVATE_KEY_PATH`; do not put credentials in command-line arguments. Standard builds use `npm run desktop:build -- --target <target> --bundles <configured bundles>`.

## Verification scope

Automated coverage includes shared UI update flows (including all-tab saves and cancellation), release signature/version tamper rejection, native updater HTTP download/signature integration, native command restrictions and installed-package startup on each OS. The macOS native smoke check validates its app signature, DMG and process startup; Chromium/WebKit interaction checks exercise the common editor. Physical projector, uncommon Linux distributions/codecs and OS trust prompts remain manual compatibility checks.
