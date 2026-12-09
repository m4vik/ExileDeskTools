# Work log — merging ExileDesk + ExileDesk Trade

Each step: what changed, why, how it was verified, the commands run. Newest at the bottom.
Paths are relative to the repo root (`ExileDeskTools/`). `$TEMP` = the Windows temp folder; nothing
in it is part of the repo.

## Steps 0–6 (2026-12-09, before this log existed — summarised from the commits)

| Commit | Step |
|---|---|
| `4554cf8` | Repo set up; local source repos (`-/`, `ExileDesk-Trade/`, `exile-deskv3/`, `v4/`) git-ignored. |
| `9616637` | Imported `exile-deskv3@aed6a66` at the root and `ExileDesk-Trade@3710a9b` under `trade/` (`git archive HEAD \| tar -x`). |
| `f105dc4` | PoE Bulk Buyer (`v4`) vendored into `trade/desktop/extensions/bulk-buyer`, loaded into the trade webview session, **Bulk buy** switch in Workspace. |
| `6c94f01` | Market page replaced by **Trade**: the Trade Electron window docked into Exile Desk (`src-tauri/src/trade_app.rs`), unpin/pin, sidebar unpin, market-server switch moved to Settings. |
| `6bf4148` | Trade → Regex in ExileDesk's Atlas look (tiles, Prefix/Suffix filter, theme groups). |
| `8780cc8` | Installer builds Trade unpacked and ships it as the `trade/` resource. |
| `1e70ae6` | Exile Desk's market data (bars, Vaal Street, flips, league) served from Trade's backend; Trade autostarts hidden. |

Commands used across those steps (representative):

```
git -C exile-deskv3 archive HEAD | tar -x -C .
git -C ExileDesk-Trade archive HEAD | tar -x -C trade
cd trade/frontend && npm ci && npm run build && npm run lint:style && npx vitest run && node --test test/*.mjs
cd trade/desktop  && npm ci && node node_modules/electron/install.js && npm test
npm ci && npx tsc --noEmit && npm test && npm run build          # Exile Desk (root)
cd src-tauri && cargo check / cargo build --no-default-features
py -m venv trade/.venv && trade/.venv/Scripts/python -m pip install -r trade/backend/requirements.txt pytest
trade/.venv/Scripts/python -m pytest tests                         # in trade/backend, DATA_DIR=$TEMP/...
npx electron-builder --win --dir --publish never                   # in trade/desktop, layout check only
powershell -File Build-Installer-Full.ps1 -CheckOnly -NoPull
```

Live checks drove the dev apps over CDP (WebView2 `--remote-debugging-port=9223`, Electron
`--remote-debugging-port=9224`) and Win32 window queries; all test processes were stopped afterwards.

## Step 7 — this work log

- Added `docs/WORKLOG.md` (this file); every later step appends what it did and the commands it ran.
- Commands: `git log --reverse --format="%h %ad %s"`, then `git add docs/WORKLOG.md && git commit && git push`.

## Step 8 — folder icon catalog + tab icons (ExileDesk Trade)

- `trade/frontend/src/components/IconPicker.jsx` (new) + `lib/iconPicker.js` (new): an icon catalog
  dialog with three sections — **Currency** (every exchange item with its in-game icon, grouped and
  searchable: currency, fragments, essences, runes, omens…), **Game items** (bundled art: waystone,
  tablets) and **Symbols** (drawn glyphs). "Default" resets the folder icon; Esc closes.
- `lib/folderMenu.js`: folder right-click → **Icon catalog…** (the old Icon submenu stays).
- `components/TreeGlyph.jsx`: new glyphs `chest`, `map`, `tablet`, `skull`, `key`, `hourglass`, `scroll`,
  `eye`, `gear`; `art:<file>` icons render bundled game art. `lib/folderLive.js`: those glyphs added to
  `FOLDER_ICONS`.
- `App.jsx`: top tabs get game icons (Board = Divine, Stash = chest, Trading = Exalted, Economy = Chaos,
  Settings = gear); `<IconPicker />` mounted once. `styles.css`: `.tab-icon`, `.ip-*` (tokens only).
- `test/icon-picker.test.mjs` (new): grouping/filter/ordering of the catalog.

Verified: `npm run lint:style` OK, `npm run build` OK, `npx vitest run` 200/200,
`node --test test/*.mjs` 750 pass / 9 fail (the same 9 failed before this step). Live: backend + Electron
dev, created a group, right-click → Icon catalog… → dialog open with 240 currency cells (CDP returned
`[true,true,240]`), screenshot checked.

Commands:

```
cd trade/frontend && npm run lint:style && npm run build && npx vitest run && node --test test/*.mjs
cd trade/backend && DATA_DIR=$TEMP/trade-data PORT=8210 MARKET_SEED= ../.venv/Scripts/python run_desktop.py
cd trade/desktop && ARBITER_DEV_BACKEND_URL=http://127.0.0.1:8210 ./node_modules/electron/dist/electron.exe . --remote-debugging-port=9224
WSMOD=trade/desktop/node_modules node $TEMP/drive/cdp.mjs 9224 "<click New group, right-click, Icon catalog…>"
node $TEMP/drive/cap.mjs 9224 $TEMP/drive/picker.png 1400 900
git add -A && git commit && git push
```
