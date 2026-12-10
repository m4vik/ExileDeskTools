# Releasing an update

Installed copies of Exile Desk check
`https://github.com/m4vik/ExileDeskTools/releases/latest/download/latest.json` (Settings → Updates, and
quietly 15 s after start). The installer carries ExileDesk Trade and the market runtime, so one release
updates all three; the bundled Trade never updates itself.

For manual installation, run `Build-Installer-Full.cmd` with no arguments. The local installer
builds without the updater signing key and is saved under `src-tauri/target/installer`.

**The repository must be public** (or the release files must live in a public repository and the
endpoint in `src-tauri/tauri.conf.json` → `plugins.updater.endpoints` must point there). While the repo
is private the check reports "No published update was found".

## The signing key

Every update is signed; the app refuses an installer whose signature does not match the public key in
`tauri.conf.json` (`plugins.updater.pubkey`).

- The Windows signing machine stores the private key in
  `%USERPROFILE%\.tauri\exile-desk-signing\exile-desk-updater.key.dpapi`. Windows DPAPI protects it
  for the creating account. **Keep a separate encrypted recovery backup**. A copy of the DPAPI file
  alone is insufficient to recover on a different machine or Windows account.
- `Build-Installer.ps1 -Release` opens the local key after bundling and passes it only to the Tauri
  signer. The script also accepts a key supplied through `TAURI_SIGNING_PRIVATE_KEY` with
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, or the legacy file `%USERPROFILE%\.tauri\exile-desk-updater.key`.
- The signer binds the setup and its version in the signature. Exile Desk 1.0.1 and later require
  that version to match the manifest. Earlier copies that contain the previous public key need a
  manual install of 1.0.1 before they can accept updates signed with the current key.

## Steps

1. Bump `version` in the Tauri config, npm manifests, Cargo manifests and MCP server to match. Updates only go up.
2. Run `Build-Installer.ps1 -Release` (or `Build-Installer-Full.cmd -Release`). It ends with `scripts/release-manifest.mjs`,
   which fills `release/`:
   - `ExileDesk_<version>_x64-setup.exe`
   - `ExileDesk_<version>_x64-setup.exe.sig`
   - `latest.json` (version, notes, signature, download URL)

   Release notes for the app: `node scripts/release-manifest.mjs --notes-file notes.md` after the build
   (rewrites `latest.json`).
3. Check that the installer, signature and manifest match, then publish those three files under
   **`v<version>`** as **latest**. Keep signing keys, local profiles, data directories and build logs off GitHub.
   The URL inside `latest.json` points at that tag, so the tag must match exactly.
4. Check: an older installed copy → Settings → Updates → Check for updates.

Installing stops Trade, the market server and the MCP server, runs the NSIS installer in passive mode
(progress bar, no questions) and starts the new version. User data in `%APPDATA%\work.exiledesk.personal`
and Trade's data stay.
