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

## Step 11 — one regex tool: Exile Desk's Atlas / Trade merged into Trade's Trading → Regex

Trade's Regex layout stays as it was: kind tiles, settings on the left (tier, revives, rarity,
corrupted/uncorrupted, yields, price) and Trade's way of writing the string (shortest unique tokens,
minimum rolls). From Exile Desk's Atlas it gains:
- **Must have (BIS)**, a third mod column: every mod there is its own required term in the string and
  its own stat group in the trade search, whatever Include's Any/All is set to. A mod sits in only one
  of Must have / Include / Exclude.
- **Exclude on tablets** (the Atlas had it; Trade's Regex only had it on waystones).
- **Relics** (Trial of the Sekhemas) as a third kind: `data/regex/pools/relic.txt` (the 36 relic mods
  from `src/poe2Catalog.json`) built by Trade's own `scripts/sync-regex-data.mjs` into `relic.json`
  (Trade-style tokens; 25 of 36 mods have sanctum trade ids), its string generator
  (`lib/regex/relic.js`) and a `sanctum.relic` trade search. Relic themes in the grouped list (Honour,
  Sacred Water, Keys/rooms/relics, Monsters and bosses, Survival); no prefix/suffix filter for relics.
- **Presets** (`lib/regex/presets.js`): the Atlas quick starts (waystones: no curses, no extra chaos,
  no −max res; tablets: waystone drops, item rarity, farming any of three; plus relic Honour / Sacred
  Water) and the 7 ready-made T15/T16 waystone searches (tier, drop chance, yields), under "Ready-made
  searches". Monster effectiveness / monster rarity now also go into the waystone trade search
  (they were only in the string).
- Exile Desk (`src/tradePage.tsx`): the main window no longer shows "Atlas / Trade" (the docked Trade
  has it); the in-game overlay keeps it, because Trade can't dock there. Exile Desk's regex library
  builder (Vendors, Custom text, the in-game regex hotkeys) is a different tool and is unchanged.

Files: `trade/frontend/src/lib/regex/{defaults,trade,waystone,tablet,index,atlas}.js`, new `relic.js`,
`presets.js`; `components/RegexView.jsx`, `components/ModPicker.jsx`, `styles.css`;
`data/regex/{pools/relic.txt,relic.json,MANIFEST.json}` (waystone/tablet tables byte-identical after the
rebuild); tests `test/regex-merge.test.mjs` (new, 5) and the kind lists in `regex-settings`,
`regex-generators`, `regex-data` (relic: 11 rows without a trade id).

Verified: frontend `node --test` 756 pass / 9 fail (the same 9 as before), vitest 200/200, lint OK,
build OK; root `npx tsc --noEmit`, `npm test` 318/0. Live (Electron + backend over CDP, screenshots):
three columns on waystones; "No curses" put the three curse mods in Exclude (`"!We|h En|hai"`); the
T16 ready-made search gave `"r 16\)" … "p c.*[1-9]..%" "r rar.*([8-9].|\d..)%"`; relics: Honour preset
filled Include with 9 mods; tablets render. The first relic try blanked the page (the rarity block read
a setting relics don't have); fixed and rechecked.

Commands:

```
node scripts/sync-regex-data.mjs                       # in trade/frontend; cmp'd waystone/tablet.json before/after
cd trade/frontend && node --test test/regex-*.test.mjs && node --test test/*.mjs && npx vitest run && npm run lint:style && npm run build
npx tsc --noEmit && npm test                           # root
trade backend on 8210 + Electron --remote-debugging-port=9224; node $TEMP/drive/cdp.mjs 9224 "<clicks>"; node $TEMP/drive/cap.mjs …
git add -A && git commit && git push
```

## Step 12 — ExileDesk Trade app icon + its own title bar

**Icon.** A new mark replaces the plain teal sphere: an obsidian tile with a gold edge, a gold ring of
two exchange arrows and a faceted gold gem, in the app's own colours (`--bg`, `--gold`, `--gold-2`).
- Source: `trade/desktop/build/icon.svg` (generated by `trade/desktop/scripts/make-icon-svg.cjs`),
  rendered with Chromium by `trade/desktop/scripts/render-icon.cjs` (run with Electron) into PNGs and a
  PNG-packed `.ico` (16–256 px); `.icns` packed from the 128/256/512 PNGs.
- Used by: `trade/desktop/build/icon.{png,ico,icns}` (exe, installer, taskbar via electron-builder),
  `trade/desktop/src/assets/app-icon.png` (the window icon, also in dev), `trade/frontend/public/app-icon.svg`
  (the header mark at rest; the orbs still spin while price history builds, `BrandOrb.jsx`),
  `public/trade-icon.svg` in Exile Desk: the sidebar's **Trade** (the old Market) entry, the
  "ExileDesk Trade" view tab and its empty states (`src/currencyArt.tsx` id `exiledesk-trade`,
  `src/main.tsx`, `src/tradePage.tsx`).

**Title bar.** On Windows Trade now opens with `titleBarStyle: 'hidden'`: no white system bar, the app's
dark top bar is the title bar (drag it, double-click to maximise) and minimise / maximise / close are
drawn in it in the app's style (gold on hover, close turns `--loss`).
- `trade/desktop/src/window-chrome.js` (new): window-button IPC and `{ framed, docked, maximized }`
  state for the renderer; `preload.js` exposes `poe2desktop.chrome`.
- `trade/frontend/src/components/WindowControls.jsx` (new) + `App.jsx` + `styles.css` (`.title-bar`,
  `.win-controls`, `.win-btn`; overlays and every control are `no-drag` so dialogs over the bar still click).
- Docked inside Exile Desk the buttons and the drag area must not exist. Exile Desk tells Trade with a
  private window message (`WM_APP + 0x2D1`, wParam 1 docked / 0 window) from `dock()` / `undock()` in
  `src-tauri/src/trade_app.rs`; Trade hooks it (`win.hookWindowMessage`). Also fixed there: an embedded
  Trade found while unpinned, or unpinned from its waiting spot, is moved on screen instead of staying
  at -32000.

Verified live: Trade standalone — the system bar is gone, three buttons in the corner, Maximise →
maximized + "Restore" label → Restore back, bar `drag`, tabs `no-drag`. Exile Desk dev with Trade
docked — no buttons and no drag area, sidebar Trade shows `/trade-icon.svg`, views are
"ExileDesk Trade" / "Trade journal"; Unpin → title bar and 3 buttons; Pin here → gone again
(screenshots). Tests: root `npx tsc --noEmit`, `npm test` 318/0; `cargo check` / `cargo build`;
Trade frontend lint OK, vitest 200/200, node 756 / 9 (unchanged); Trade desktop the same 17 failing
tests as with the change stashed (compared by name). Not checked: the header icon at rest (price history
was still building, so the orbs were spinning), and the installer build.

Commands:

```
node $TEMP/drive/icon/make-svg.cjs $TEMP/drive/icon/icon.svg
cd trade/desktop && ./node_modules/electron/dist/electron.exe $TEMP/drive/icon/render.cjs <dir>   # PNGs + .ico
node -e "<pack ic07/ic08/ic09 PNGs into build/icon.icns>"
cd src-tauri && cargo check && cargo build
npx tsc --noEmit && npm test ; npm run dev ; npm run market ; ./src-tauri/target/debug/exile-desk.exe
cd trade/frontend && npm run lint:style && npm run build && npx vitest run && node --test test/*.mjs
cd trade/desktop && npm test ; git stash && npm test && git stash pop     # failing names compared
node $TEMP/drive/cdp.mjs 9224|9223 "<clicks>" ; powershell -File $TEMP/drive/shot.ps1 <png>
git add -A && git commit && git push
```

## Step 13 — window chrome, Trade close → back into Exile Desk, wide screens, campaign, build packs

**Trade unpinned → close returns it.** `trade/desktop/src/window-chrome.js`: a Trade that Exile Desk
docked (started with `--exiledesk-embedded`, or got a dock message) no longer quits on close / Alt+F4
while unpinned — it hides. `src-tauri/src/trade_app.rs`: `refresh()` sees the unpinned window hidden
and docks it back; `watch()` (350 ms thread, started in `main.rs`) does that even when the Trade page
isn't open, brings Exile Desk forward and emits `trade-returned` (main.tsx opens the Trade page).
`WM_DOCK_STATE` wParam 2 (`DOCK_RELEASE`) is sent from `shutdown()` before `WM_CLOSE`, so quitting
Exile Desk still closes Trade; Trade also closes normally if its parent process is gone.
`src/tradePage.tsx` follows Rust's `pinned` instead of overriding it from localStorage. Trade's close
button reads "Back to Exile Desk" while hosted. Test: `trade/desktop/test/window-chrome.test.mjs`.

**Trade dock fills the page.** `src/style.css`: while the dock shows, the page is one window tall,
views and the pin bar share a row and `.trade-dock` takes the rest (was `100vh - 210px`).

**Exile Desk title bar + icon.** Main window `"decorations": false` (tauri.conf.json), own bar
`src/ui/titleBar.tsx` (icon, name, section, drag/double-click, min/max/close — close still asks via
CloseRequested). Window permissions added in `capabilities/default.json`. New icon (obsidian tile,
gold route ring, waystone — same family as Trade's): `public/app-icon.svg` from
`scripts/icon/make-app-icon-svg.mjs`, rasterised by `scripts/icon/render-app-icon.mjs` (headless Edge)
into `src-tauri/icons/icon.ico` (16–256; the old one was a 766-byte placeholder).

**Wide screens.** `main` lost its 1380 px cap; Builds splits into two columns from 1800 px; Info bars
fields are capped; Campaign (fork) moved the timer into the run's top row and splits into two columns
from 1800 px. Zone objectives list got its missing styles.

**Campaign progression audit** (details in the fork report): re-entering an already finished zone
(town portal and back) skipped steps in 8 places of the built-in route — fixed in `zones.rs`
`resolve_advance` and `shared/campaignTracker.ts`; the same arrival logged twice counts once; Riverbank
no longer auto-starts non-Act-1 routes. `server/campaignProgression.test.ts` (real log lines) + Rust tests.

**Build / hint packs** (`exile-desk-pack/1`): `shared/guide/pack.ts` (validator with JSON paths, merge,
migration of `exile-desk-build/1`), Builds tab import/export/template/AI prompt/packs list, packs
folder `%APPDATA%\work.exiledesk.personal\packs` (`src-tauri/src/guide_packs.rs`), MCP server
`server/mcp.ts` (`npm run mcp`), docs `docs/PACK-AUTHORING.md`, templates in `docs/templates/`.

Verified: `npx tsc --noEmit`, root `npm test` 338/0, `cargo test --no-default-features` 52/0,
`cargo build`; Trade desktop `window-chrome` test 5/5. Screenshots via headless Edge at 2560×1440 and
1280×800 (Campaign, Builds, Info bars, Conveyor, Craft, Trade). Live debug app: title bar, icon,
maximise/restore, objectives. Not checked live: the Trade dock/unpin/close round trip (Trade's
node_modules aren't installed here and no installed Trade exists), Trade frontend lint/vitest (no
node_modules), the installer build.

## Step 14 — ExileDesk Trade unpinned: minimise, close, pin back

Reproduced live (Exile Desk debug build + Trade desktop from source, Win32 window dumps and screenshots).
- **Pin while minimised → grey block.** `dock()` re-parented a minimised window and left it minimised.
  Now it is restored first (`SW_SHOWNOACTIVATE`).
- **Close (X) of unpinned Trade → grey after pin back.** Trade hides itself (`win.hide()`), so Electron
  believed the window hidden while Win32 showed it, and Chromium did not paint it. Exile Desk now sends
  the message `3` (“shown on the page”) when it shows a docked Trade for the first time after a hide or
  minimise; Trade then calls `showInactive()`. Shown-state is tracked in `Inner.shown`.
- **Close could really quit Trade.** The host check used the parent pid, which is a launcher stub in an
  installed build. Exile Desk now passes `--exiledesk-host=<pid>` and Trade checks that pid.
- Unpin raised behind the main window: `undock()` now calls `BringWindowToTop` as well.

Verified live: unpin → minimise (Trade's own −) → Pin here → docked and painted; unpin → X → back in the
Trade tab, painted, Trade still running. Tests: `trade/desktop` `window-chrome.test.mjs` 7/7, `cargo test
--no-default-features` 52/0. Not checked: the full Trade test suite, quitting Exile Desk while Trade is
unpinned.

Commands:

```
cd trade/desktop && npm ci && node node_modules/electron/install.js && node --test test/window-chrome.test.mjs
cd trade/frontend && npm ci && npm run build                  # Trade UI bundle for a source run
cd src-tauri && cargo build && cargo test --no-default-features
EXILE_DESK_PROFILE=<tmp> ./src-tauri/target/debug/exile-desk.exe   # starts Trade from trade/desktop
powershell winstate2.ps1 / shot.ps1 / click.ps1                    # Win32 state + screenshots
```
