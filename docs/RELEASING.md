# Releasing an update

Installed copies of Exile Desk check
`https://github.com/m4vik/ExileDeskTools/releases/latest/download/latest.json` (Settings → Updates, and
quietly 15 s after start). The installer carries ExileDesk Trade and the market runtime, so one release
updates all three; the bundled Trade never updates itself.

**The repository must be public** (or the release files must live in a public repository and the
endpoint in `src-tauri/tauri.conf.json` → `plugins.updater.endpoints` must point there). While the repo
is private the check reports "No published update was found".

## The signing key

Every update is signed; the app refuses an installer whose signature does not match the public key in
`tauri.conf.json` (`plugins.updater.pubkey`).

- Private key: `%USERPROFILE%\.tauri\exile-desk-updater.key` (no password). It is not in the repo.
  **Back it up** (password manager or an offline copy). If it is lost, installed copies cannot accept
  updates any more: users would have to install the next version by hand.
- `Build-Installer.ps1` reads it, or `TAURI_SIGNING_PRIVATE_KEY` (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`)
  when set, e.g. on a build server.
- A new key needs a new `pubkey` in `tauri.conf.json`, and only versions built after that accept it.

## Steps

1. Bump `version` in `src-tauri/tauri.conf.json` (and `package.json` to match). Updates only go up.
2. Run `Build-Installer.ps1` (or `Build-Installer-Full.cmd`). It ends with `scripts/release-manifest.mjs`,
   which fills `release/`:
   - `ExileDesk_<version>_x64-setup.exe`
   - `ExileDesk_<version>_x64-setup.exe.sig`
   - `latest.json` (version, notes, signature, download URL)

   Release notes for the app: `node scripts/release-manifest.mjs --notes-file notes.md` after the build
   (rewrites `latest.json`).
3. On GitHub create a release tagged **`v<version>`**, upload the three files, publish it as **latest**.
   The URL inside `latest.json` points at that tag, so the tag must match exactly.
4. Check: an older installed copy → Settings → Updates → Check for updates.

Installing stops Trade, the market server and the MCP server, runs the NSIS installer in passive mode
(progress bar, no questions) and starts the new version. User data in `%APPDATA%\work.exiledesk.personal`
and Trade's data stay.
