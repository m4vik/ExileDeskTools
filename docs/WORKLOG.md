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

## Step 9 — hotkey / Ctrl+C conflicts between Exile Desk, Trade and EE2

Audit: the two apps share no default combo (Exile Desk: Ctrl+D, Ctrl+Shift+…; Trade: Ctrl+G travel).
The real overlaps were:
1. Trade's EE2 integration polled the clipboard every 600 ms with no app/foreground filter, so every item
   Exile Desk copies (its Ctrl+D price check sends Ctrl+C to the game; Conveyor reads each Ctrl+C) also
   landed in Trade's Workspace → History.
2. Exiled Exchange 2's default price check is Ctrl+D — the same press as Exile Desk's price check — and
   nothing told the user. A combo Trade holds (RegisterHotKey) made Exile Desk's error say only
   "Shortcut unavailable".

Changes:
- `trade/desktop/src/integrations/exiled-exchange/index.js`: `hotkeyOnly` option. Items then come only
  from EE2's own hotkey presses; the clipboard poll starts only as the fallback when the keyboard hook
  can't run. `trade/desktop/src/main.js` sets it when Trade runs inside Exile Desk
  (`--exiledesk-embedded` or the bundled marker). Standalone Trade is unchanged.
- `src-tauri/src/hotkey_peers.rs` (new): reads ExileDesk Trade's travel hotkey
  (`%APPDATA%\ExileDesk Trade\desktop-settings.json` → `focusHotkey`, default Ctrl+G) and EE2's shortcuts
  (`%APPDATA%\exiled-exchange-2\apt-data\config.json`, or EE2's defaults if it is installed without a
  config). Read-only.
- `src-tauri/src/hotkeys.rs`: `hotkey_settings` adds `shared` per binding; `set_hotkey` names the owner
  when registration fails ("Shortcut unavailable: ExileDesk Trade — travel to hideout uses it…").
- `src/hotkeys.tsx` + `src/campaign.css`: Settings → Hotkeys shows "Also used by …" under a shared combo.
- `trade/frontend/src/components/TradingSettings.jsx`: Trade's "taken" toast names the likely owners;
  `test/lifecycle/operation-recovery.test.jsx` updated to the new text.
- Tests: `trade/desktop/test/ee2-lifecycle.test.mjs` (+1: hotkeyOnly runs no poll, falls back when the
  hook is blocked); `hotkey_peers` Rust tests (normalizing, Trade saved/default, EE2 config/defaults).

Verified: `cargo test --no-default-features hotkey` 4/4, `cargo check` (only the 3 old dead-code
warnings), `npx tsc --noEmit`, root `npm test` 0 fail, Trade desktop `npm test` 263 pass / 16 fail
(baseline with the change stashed: 261 / 17), Trade frontend vitest 200/200, `lint:style` OK.
Not checked live: EE2 isn't installed on this PC, and with no saved Trade hotkey nothing in Exile Desk
overlaps Ctrl+G, so no warning shows here.

Commands:

```
cd trade/desktop && node --test test/ee2-lifecycle.test.mjs && npm test
git stash && npm test && git stash pop                 # baseline failure count
cd trade/frontend && npx vitest run && npm run lint:style
cd src-tauri && cargo test --no-default-features hotkey && cargo check
npx tsc --noEmit && npm test                           # root
git add -A && git commit && git push
```

## Step 10 — Trading → Mods showed no item types (bases)

Cause (not the league): the Mods tab reads the `mod_pools` / `mod_currencies` tables. Upstream Trade
gets them from its market seed; our build ships no seed and nothing built them, so they stayed empty
(`/api/mods/pools` → `{"pools":[],"currencies":[]}`). A manual `POST /api/mods/refresh` filled them
(94 pools, 16 currencies) in about 5.5 minutes (it reads RePoE and poe2db).

Changes:
- `trade/backend/app/main.py`: `_mods_build_loop` runs when there is no seed. It builds the tables 15 s
  after start if they are empty or older than a week, stamps `mods_built_at` in kv, retries after 6 h
  if the build fails (offline), and checks once a day. `/api/mods/pools` also returns `building`.
- `trade/frontend/src/components/ModsView.jsx`: while the tables are empty, the tab says it is building
  them (when `building`) and re-reads every 20 s, so it fills in without a restart.
- `trade/backend/tests/test_mods_build_loop.py` (new): empty → one build + stamp; fresh → no build;
  failed → retry sooner.

Verified: pytest 3/3; frontend lint OK, vitest 200/200, node tests 750 / 9 (unchanged). Live, with
an empty data folder: the tab showed the "building" note (screenshot), the backend logged
"building the mod tables (none yet)" and then "mod tables built: 94 pools" after about 5.5 minutes, and
the tab filled in by itself (Rings: prefix/suffix tables). After a restart the tables were there at
once and no rebuild ran.

Commands:

```
cd trade/backend && DATA_DIR=$TEMP/trade-data PORT=8210 MARKET_SEED= ../.venv/Scripts/python run_desktop.py
curl -s http://127.0.0.1:8210/api/mods/pools ; curl -s -X POST http://127.0.0.1:8210/api/mods/refresh
DATA_DIR=$TEMP/trade-test-data ../.venv/Scripts/python -m pytest tests/test_mods_build_loop.py -q
cd trade/frontend && npm run lint:style && npx vitest run && node --test test/*.mjs && npm run build
DATA_DIR=$TEMP/trade-data-fresh ... run_desktop.py      # empty-folder live check + restart check
node $TEMP/drive/cdp.mjs 9224 "<Trading → Mods>" ; node $TEMP/drive/cap.mjs 9224 mods-built.png 1400 900
git add -A && git commit && git push
```
