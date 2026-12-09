# ExileDesk Trade — project contract

ExileDesk Trade is m4vik's fork of [Arbiter](https://github.com/Shazambom/shazam-poe2-dashboard)
(MIT, © Shazambom): a Path of Exile 2 trading desk — Electron shell + bundled Python backend +
React UI. Repo: `m4vik/ExileDesk-Trade`. Read [`docs/dev-notes.md`](docs/dev-notes.md) before
touching code; upstream-era docs are kept in `docs/` for reference and may mention the
original author's server, Discord and release flow — none of that applies to the fork.

## ⛔ The desktop contract — nothing leaves the machine except updates

- The packaged app is self-contained: it spawns its own backend (`desktop/backend-bin/poe2arb-backend.exe`,
  PyInstaller) on `127.0.0.1:8210` and keeps its SQLite DBs in the user-data dir
  (`%APPDATA%/ExileDesk Trade/data`). Every `/api` call goes to that local backend.
- Outbound calls allowed: pathofexile.com / poecdn (game data, trade, exchange digest), the public
  market-data sources the backend already uses (poe2scout etc.), and the **auto-updater**
  (electron-updater `github` provider → `m4vik/ExileDesk-Trade` releases).
- **No telemetry, no feedback upload, no author endpoints.** `desktop/src/telemetry.js` and
  `backend/app/devtelemetry.py` are kept as the single diagnostics sink but only write to the
  local log. Don't add a remote sender or a hard-coded host.
- The pathofexile.com rate budget has ONE owner: the bundled backend (`gateway.Policy`). The
  Electron live-search engine reserves/reports through `POST /api/ratelimits/acquire|observe`
  on loopback (`desktop/src/trade/budget.js`); never re-implement header parsing in JS.
- On first launch the app copies an existing upstream `%APPDATA%/Arbiter` profile into its own
  folder (`desktop/src/migrate-userdata.js`); it never modifies the upstream install.

## Build & release (Windows)

- `Build-Exe.cmd` at the repo root does everything: backend (`desktop/build-backend.sh` via Git
  Bash, incl. its frozen-binary smoke test) → frontend (Vite → `desktop/app-dist`) →
  electron-builder. Output in `desktop/release/`: `ExileDesk-Trade-Setup-<ver>.exe` (NSIS),
  `ExileDesk-Trade-<ver>-win-x64.zip` (portable), `latest.yml`.
- Needs Node 22+, Python 3.12 (`%LOCALAPPDATA%/Programs/Python/Python312`), Git for Windows.
- To ship an update: bump `desktop/package.json` `version`, run `Build-Exe.cmd`, create a GitHub
  release tagged `v<ver>` on `m4vik/ExileDesk-Trade` and upload the Setup `.exe`, its `.blockmap`
  and `latest.yml`. Installed apps pick it up automatically. Asset names must stay space-free.
- Builds are unsigned (SmartScreen warns on first run). No bundled market seed: the app crawls
  market history live on first run.

## Tests

- Backend: `python -m pytest backend/tests` (with `DATA_DIR=<tmp>` and empty `MARKET_SEED`).
- Desktop: `cd desktop && npm test`. Frontend: `cd frontend && npx vitest run` and `node --test test/*.mjs`.
- Known: some upstream tests are macOS/POSIX-only (path handling, watchdog, seed publishing,
  deleted `ops/` scripts) and fail on Windows; don't treat those as regressions.

## Debugging

This is how you debug stuff: [`docs/desktop-debugging.md`](docs/desktop-debugging.md)
— build the local desktop app, launch it with `--remote-debugging-port=9222`, and
drive the real renderer over CDP (`desktop/scripts/cdp.mjs` / `shot.mjs` / `console.mjs`) to
validate UI changes against live backend data. A passing `vite build` proves compilation, not
that the feature renders correctly — always drive the app before claiming a UI change works,
and drive it **before every commit**. ⚠️ The dev launch uses the SAME data dir as the packaged
app (`%APPDATA%/ExileDesk Trade/data`): probe `/api` read-only, exercise writers
through the UI as a user would, never `PUT`/`POST` synthetic payloads at user-data endpoints
(a write probe once wiped the owner's saved searches; `user.sqlite.bak-N` was the safety net).

## Building a feature — the flow (owner directive 2026-10-03; updated 2026-11-22)

**Dependabot check → Plan → TDD → QA → code review → send to the owner to review locally.**

- **Up front (before feature work):** check all open Dependabot security alerts (`gh api repos/:owner/:repo/dependabot/alerts?state=open`) and open Dependabot PRs (`gh pr list --author "app/dependabot"`). Prioritize resolving open alerts and updating actionable dependency PRs before starting new feature work; if a major bump has an upstream blocker, document it and note what it takes to clear.
- **Feature steps:** the plan is decided per feature (exploration, research, an arena or a mockup, as needed). Each step finishes, and its findings are fixed, before the next starts; nothing ships without an explicit "ship". What each step must produce and the skills that run it: [`docs/feature-flow.md`](docs/feature-flow.md).

## UI styleguide — the visual contract

The frontend's design system (dark "vault" theme: slate surfaces, one gold accent, IBM
Plex Sans, tabular figures) is documented in [`docs/ui-styleguide.md`](docs/ui-styleguide.md).
Design tokens live in the `:root` block of `frontend/src/styles.css` (the single source of
truth), mirrored for JS/Recharts consumers in `frontend/src/theme.js`. **Never paste a raw
hex** — use `var(--token)` in CSS or the `theme.js` export in JS. It's enforced: `cd frontend
&& npm run lint:style` (zero-dep checker, also runs in CI) fails on hex that duplicates a
token or on colors pasted into JSX. New colors → add a semantic token to `:root`, mirror in
`theme.js` if JS needs it, then reference the token.


## Database: user data vs market data

The DB is split (IMPLEMENTED 2026-09-14) into **`user.sqlite`** (persist forever, migrate
carefully — settings, capital, session, watches; `backend/app/migrations_user.py`) and
**`market.sqlite`** (disposable financial/operational data, seeded from a gzipped snapshot
bundled in the binary at build time, replaced wholesale on newer snapshots (the client's
league-history crawl newer than the seed's is carried over, `db._carry_crawl`), and caught up
to now by the watermark-driven crawl). The split is invisible to users: a seeded install shows a
populated board instantly and only the loading orb (driven by `/api/backfill`) ever surfaces
real work. Highest-level rules:

- **Never lose user data; never blow away user data.** Market data is disposable and rebuildable.
- Adding **user** schema → write a numbered migration. Adding/changing **market** schema → bump
  the snapshot version and ship a new snapshot (no migration).
- New `kv` keys must be classified (user vs operational) in `db.py`.
- **⚠️ If you change the DB on the DATA (market) side in ANY way — a table, a column, a kv
  routing rule, a file/path, the split layout — you MUST verify snapshot generation still
  works against the change.** The seed exporter (`ops/export-market-snapshot.py` +
  `ops/publish-market-snapshot.sh`, run by shazam's root cron) reads the live DB directly and
  is easy to silently break: the DB split moved market data to `market.sqlite` and operational
  kv to `kv_ops`, but the exporter still pointed at the legacy `poe2arb.sqlite` / `kv` table,
  so the bundled seed silently froze until fixed. After any market-side change, run the
  publisher on shazam (`ops/publish-market-snapshot.sh`, through `sshshazambom sudo`) and confirm the
  `market-seed-latest` GitHub asset's version advances. Seeds ship to desktop builds **only**
  via that GitHub release (Windows CI + the Mac build both pull it); the LAN `/downloads`
  channel is gone. The exporter derives each seed table's DDL from the live DB and takes its
  table list + retention from `backend/app/datapolicy.py` — the ONE definition of user-vs-market
  kv keys and market retention (`db.py`, `migrations_user.py` and the exporter all import it).

Full design + rules + implementation plan live in `docs/`:

- [`docs/db-architecture.md`](docs/db-architecture.md) — design & data classification.
- [`docs/db-maintenance.md`](docs/db-maintenance.md) — how to evolve each DB going forward.
- [`docs/db-split-handoff.md`](docs/db-split-handoff.md) — the historical build plan (done 2026-09-14).

## Design philosophy — an ecosystem, not a ball of dashboards

New capabilities must knit into a single harmonious app, NOT each become another page. A
"big ball of dashboards and mud" is the failure mode to avoid. Before building a feature,
decide the RIGHT surface for it — most are not a new page:

- **Time-sensitive discovery** ("what's about to move", a fired signal) → a **notification /
  inbox** entry. Clicking it opens the SAME graph/metric UI the dashboard already uses
  (reuse `CardDetail`), never a bespoke page.
- **A signal that improves another feature** (e.g. exchange-graph **centrality** informing
  which routes/bridge currencies to suggest, or priming "what propagates") → a **background
  signal** feeding existing tools, not a visible tab.
- **An enrichment** ("can I cash out?", realizable-vs-paper value, cheap-vs-history) → a
  **badge / column / section** on an existing view (Board, `CardDetail`, Capital), not a
  standalone screen.
- Give something its **own sub-tab only** when it's a genuinely distinct primary workflow
  (as Hold and Arbitrage are).

**⛔ Restraint — cut, don't clutter (owner directive 2026-09-17).** The app must look nice and
streamlined; nothing on screen may distract the user.

- **Ruthlessly cut UI that isn't used.** A control that no longer drives anything, a status for a
  retired feature, a legend nobody acts on — delete it in the same change that made it useless.
- **Don't propagate logic decisions to the view.** Which algorithm ran, which source won, what was
  filtered or judged implausible, how a pricing currency was chosen — that is OUR business. Do the
  work in the backend; give the view the answer, not the reasoning.
- **Present the information the user requires and nothing more.** Required = the value, its unit,
  and what it is measured against when that isn't obvious. Provenance, counts, diagnostics and
  caveats go to docs, logs and beta telemetry — never the screen. Depth belongs one level down
  (zoomed card / expanded row), not on the base card.
- A new rule is **not narrated on screen**, and does not get an on/off setting either (see "Configuration").
Full statement in [`docs/ui-styleguide.md`](docs/ui-styleguide.md) → "§0 Restraint".

Rules of thumb: **reuse UI relentlessly** — new data flows into existing components
(`CardDetail`, board sparkline/graph, chips, capital card) first. Features should cross-link
and share data through the fewest new surfaces. Think ecosystem, not screens.

## Configuration (owner directive 2026-10-02)

- **Minimize config.** Choose the simplest safe, correct design. No speculative settings or abstractions.
- **Defaults and tuning values live in code constants** (`TAU`, TTLs, limits). Making one user-adjustable requires a
  concrete need and explicit owner approval, never an AI decision.
- **No environment variables for configuration — banned.** The desktop app is configured by code constants and the
  user's settings, nothing else. The few variables `main.js` passes to the bundled backend/sidecar at spawn (`DATA_DIR`,
  `PORT`, `ARBITER_PARENT_PID`, …) are process plumbing, not a config surface: never add a variable that changes
  product behaviour, and never read a feature switch from one.
- **User settings hold only what a user genuinely needs to choose.** No on/off switches for features: a feature that
  is worth shipping is simply on (owner, 2026-10-02: "don't add settings to disable features like this").
- **Look for an existing home before adding config.** A new setting never justifies a new table or a new kv key when
  the settings blob or an existing key fits.
- **Check related settings before adding one.** Two booleans mean four states: raise invalid combinations,
  prerequisites and chances to merge settings with the owner before implementing.

## Which currency to show an amount in: the volume rule

**When unsure what currency to display something in, follow the volume rule** (owner, 2026-09-28).
A thing is shown in the market that actually trades it: its highest-volume counterpart
(`counterparts_by_volume` in `backend/app/arbitrage/graph.py`; `board.default_numeraire` names it),
full stop — no walking down the ranking (owner, 2026-10-08: "follow the volume rule and then apply
readable side to the volume rule"; the walk once put Exalted in verisium and Chaos in Vaal). The
number is **that market's own rate** (`Graph.direct_rate`), never a conversion through exalted, drawn
on **the side that reads at least 1** (`frontend/src/lib/price.js` `readable`, the one `<Rate>`
element): Chaos in Divine is 0.093, shown as "10.7 per Divine"; the reference is "749 per Divine".
A flipped card flips its line and its % with the number. The backend never flips: it hands the
market and the rate; the view picks the side.

- **Precise first.** An amount already held in a currency (a sale's price, a holding) shows in
  that currency, raw. A price shows in its trading market at the traded rate. Converting one
  currency into another through ex can mislead: it is not what anyone traded.
- **Readable second.** Humans read neither huge nor tiny numbers well, so a native number that is
  too large is re-denominated by the wealth rule (`frontend/src/lib/wealth.js`, `<Wealth>`) as an
  **approximation**. The wealth rule is only ever that fallback, or the one number for a sum across
  currencies (a Capital total); it never replaces a native amount that exists.
- **Comparisons keep a common scale.** Where rows are compared by worth (route margins), keep the
  native figure and its market-relative value side by side, so a 1 div margin reads bigger than a
  1 ex margin.

## Heavy analytics: a local sidecar runtime, not a bloated binary

The stdlib-bias keeps the MAIN backend binary lean. When a capability genuinely needs a heavy
library (graph algorithms via `networkx`, time-series motif/anomaly via `STUMPY`, DTW via
`dtaidistance`, pattern mining), **do NOT reimplement it and do NOT bloat the main binary.**
Run it in a **separate bundled local runtime** (its own process + its own deps), bundled
per-platform and spawned locally exactly as the app already spawns the PyInstaller backend.

**Transport = SQLite, not a network layer** (decided via arena + owner steer). No loopback
server, no port, no socket. Instead:

- The sidecar reads `market.sqlite` **read-only** (WAL → concurrent readers) for BULK input, so
  large series/matrices never cross a channel.
- Sidecar → backend results/events flow through a **dedicated SQLite table** (an outbox/queue
  pattern; evaluate an existing SQLite-backed queue/event library rather than hand-rolling —
  per "use libraries, don't reimplement"). The sidecar is the sole writer of that table; the
  backend reads it. Backend → sidecar control (job triggers) is symmetric (a jobs row it polls).
- Endpoints only ever READ the cache table, so the sidecar can never take down a request
  (graceful degrade when it's down).

**Lifecycle:** the sidecar is the backend's child (supervision tree Electron → backend →
sidecar). It dies on the backend's exit; guarantee no-dangling with a **PARENT_PID watchdog**
(retrofit the same watchdog to the backend — today it can dangle on a hard Electron crash).

This preserves the DESKTOP CONTRACT: the sidecar is LOCAL, bundled per-platform like the
backend — NOT a remote call. (If "internal-network"/LAN access is ever intended for a shared
analytics service, that changes the contract and must be confirmed explicitly first.)

## Porting library code: port the tests first

When you PORT/vendor a piece of an open-source library (rather than pip-installing it as a
dep), **port that code's TESTS for the piece first, watch them fail, then port the code** until
they pass. Never port implementation without its tests. This keeps vendored algorithms faithful
to their upstream behavior and is TDD applied to porting.

## Mistakes & prevention

### 2026-11-22: Stash -> Merchant verified with a mocked user, siloed logic, and broken expired-session recovery

**What went wrong:**

1. **Verified against a mocked synthetic user instead of the owner's real Arbiter profile.** Offline Chromium screenshots used a fake account (`ExileTrader#4821`) and mocked IPC responses rather than driving the real desktop app against `~/Library/Application Support/Arbiter`. That hid two live failures until the owner asked to test with their real logged-in account:
   - Live `pathofexile.com` returned `404` on `/character-window/get-account-name`, forcing fallback to `/my-account`, which `proxy.js` was requesting with `Accept: application/json` and `X-Requested-With: XMLHttpRequest` instead of HTML headers.
   - The owner's stored `POESESSID` in `user.sqlite` (from `2026-10-08`) had expired on GGG's side while `/api/status` still reported `session.connected: true` (because `backend/app/session.py`'s `validate()` hits `exchange_post`, which returns `200 OK` even on expired/bogus cookies; Python cannot hit Cloudflare-gated `/my-account` without `cf_clearance`). When `merchant:fetch` returned `{ ok: false, error: 'auth', status: 401 }`, `MerchantView` showed a dead **Retry** button instead of **Connect PoE account**, and `doConnect()` did not re-fetch when `isLoggedIn` was already `true`.
2. **Built as a disconnected silo with needless UI friction.** The first pass added an account selector and a manual **Load shop** button, sorted mixed currencies by raw numbers instead of pairwise conversion via `exchange()`, and duplicated floor-check/UI primitives instead of reusing Arbiter's shared subsystems.

**How to prevent this in the future:**

- **Real-profile desktop drive is mandatory; mock harnesses never count as verification.** Before claiming any desktop/Electron/trade feature works, run `npm --prefix desktop run build:frontend` (so `desktop/app-dist` is not stale), launch the real Electron app against `~/Library/Application Support/Arbiter` (`env -u ELECTRON_RUN_AS_NODE` inside Electron host shells; probe user data read-only), and verify the live UI and real `pathofexile.com` HTTP endpoints over CDP. Never present mock-user screenshots as proof that a feature works.
- **Never trust `status.session.connected` alone as proof of an active PoE session.** Stored `POESESSID` values can expire on GGG's servers or drop from Chromium's cookie jar while `/api/status` stays `connected: true`. Every desktop view that calls `pathofexile.com` must treat `{ ok: false, error: 'auth' }` as an actionable reconnect state: render a direct **Connect PoE account** button (never a dead **Retry**), reload immediately after reconnect even if `isLoggedIn` was already `true`, and ship a Vitest lifecycle regression test covering `session.connected: true` + `auth` error -> reconnect -> auto-reload.
- **Probe live `pathofexile.com` endpoints and headers before hardcoding them.** Do not assume legacy PoE1 endpoints (like `/character-window/get-account-name`) still exist or accept `Accept: application/json` + `X-Requested-With: XMLHttpRequest` on HTML routes. Verify the real HTTP status and response in Electron's session once during dev.
- **Subsystem reuse audit before coding (the orchestra rule).** Before writing a new view, fetcher, comparator, or modal, list the existing shared modules it must wire into (`frontend/src/lib/price.js` `exchange`, `wealth.js` `stashUnit`, `relaxQuery.js`, `CardDetail.jsx`, `nav.js`, `workspaceStore`, `/api/sales`, `desktop/src/trade/listings.js` `makeRechecker`, `modsearch.js`). Default user-scoped tabs straight to the logged-in user on tab open with zero account selector or manual "Load" button unless multi-account lookup is explicitly requested.

## Layout

- `backend/` — FastAPI + SQLite (`run_desktop.py` is the local-mode entrypoint; reads
  `DATA_DIR`/`PORT` env). Prices for every traded currency thread through
  `arbitrage.Graph.ref_values()` (exchange graph + poe2scout fallback); `arbitrage/` is a
  package (graph / routes / convert / board behind one facade). Shared vocabulary lives in
  `marketseries.py` (anchors, window→days, day helpers) and `datapolicy.py`.
- `frontend/` — React/Vite/Recharts. `desktop/` — Electron shell (local UI server + bundled
  backend manager + updater). `docs/` — architecture & maintenance docs.

A **detailed module-by-module map** (and the dev loop, gotchas, testing, and settings-feature
checklist) is in [`docs/dev-notes.md`](docs/dev-notes.md) — read it before touching code.
