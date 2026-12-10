# Exile Desk MCP server

`server/mcp.ts` lets an AI client work with Exile Desk: write builds and campaign hints (guide packs), and
read the market from ExileDesk Trade and the in-game Vaal Street captures. No dependencies; Node 22.18+
runs the TypeScript directly.

## Tools

Guide packs (the only tools that write, and only to the packs folder):

| Tool | What it does |
|---|---|
| `get_guidelines` | Pack rules (fidelity to the source build, per-act gem progression, vendor checks, hint markup), file format, zone list and guaranteed gem sources. Read first. |
| `get_template` | Example pack, or every zone as editable patches (`kind: "full"`). |
| `list_zones`, `get_generic_hints` | Campaign route and the built-in hints. |
| `get_campaign_gem_sources` | Guaranteed Uncut Gem sources per act and zone (kind, level, optional), per-act gem level limits, the gem level → character level table and the character level span of each act (`characterLevelByAct`, for guides split by level). |
| `validate_pack` | Checks a pack exactly as Exile Desk does, plus `advice`: gaps in the gem progression and vendor checks (advisory, the pack stays valid). |
| `add_pack`, `list_packs`, `get_pack`, `remove_pack` | Save, list, read and delete packs in `%APPDATA%\work.exiledesk.personal\packs`. |

Market (read only, marked `readOnlyHint`):

| Tool | Source |
|---|---|
| `market_status` | Trade `/api/status`: league, data freshness. |
| `get_currency_prices` | Trade `/api/exiledesk/prices`: exchange values in Exalted. |
| `get_unique_prices` | Trade `/api/uniques` (poe2scout): filter by name, category, minimum price. |
| `find_arbitrage_loops` | Trade `/api/routes/stream`: profitable exchange loops with steps, profit, gold, fill time. |
| `convert_currency` | Trade `/api/convert`: cheapest path from one currency to another. |
| `get_market_history` | Trade `/api/market/history`: one pair's price history, thinned to about 60 points. |
| `get_movers` | Trade `/api/movers`: biggest gainers and crashers. |
| `list_saved_searches` | Trade `/api/trading/workspace`: saved searches and which are live. Never writes. |
| `get_flip_ideas` | Market server `/v1/market/flips`. |
| `short_arbitrage` | In-game captures in `desk.sqlite` (read only) + `shared/shortArbitrage.ts`: live loops with "I have → I want" steps and the rate directions still to read. |

Market tools need ExileDesk Trade running (Exile Desk starts it) on `EXILEDESK_TRADE_URL`
(default `http://127.0.0.1:8210`); flip ideas need the market server on `EXILE_DESK_MARKET_URL`
(default `http://127.0.0.1:4178`, bearer `MARKET_TOKEN` if set). When a service is down the tool
returns an error that says what to start.

Live Search imports (no running service needed):

| Tool | What it does |
|---|---|
| `find_trade_entries` | What the trade site knows: unique names and bases, base types, stat filter ids by text (including option stats such as From Nothing keystones), categories and filter options. |
| `build_search_import` | Checks folders of trade2 queries (names, bases, stat ids, filter options, at most 20 per folder, 16 KB per query) and writes a version 2 workspace file to Downloads (`EXILE_DESK_EXPORTS` overrides). The user imports it in Trade: Settings → Trading → Workspace → Import → Merge. Nothing is written when a search is wrong; `dry_run` only checks; `allow_unlisted` lets a new league's unique through. |

Trade data comes live from `pathofexile.com/api/trade2/data/{items,stats}`, cached 12 h in
`<profile>\trade-data`; offline, the copy shipped in `market-runtime\tradeData` (repo: the EE2 vendored
data) is used. Filter options: `shared/tradeFilters.json`. Trade's own saved searches are never written.

## Codex (stdio)

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.exile-desk]
command = "C:\\Users\\<you>\\AppData\\Local\\Exile Desk\\market-runtime\\node.exe"
args = ["C:\\Users\\<you>\\AppData\\Local\\Exile Desk\\market-runtime\\server\\mcp.ts"]
```

From a source checkout: `command = "node"`, `args = ["<repo>\\server\\mcp.ts"]`. Claude Desktop and
Cursor take the same command and arguments.

## ChatGPT (Streamable HTTP)

ChatGPT connects only to a remote HTTPS MCP server. Exile Desk's Settings → AI (MCP) starts:

```
node server/mcp.ts --http <port>        # or EXILE_DESK_MCP_PORT=<port>; port 0 = any free port
EXILE_DESK_MCP_TOKEN=<secret, 32+ chars of A-Z a-z 0-9 - _>
```

The server listens on 127.0.0.1 only, prints `EXILE_DESK_MCP_LISTENING <port>` when ready, and
serves `POST /mcp/<token>` (JSON-RPC message or batch, plain JSON responses; notifications get 202).
`GET /health` answers `{ok:true}` without the token. Any other path, including a wrong token, is 404.
The app then puts a tunnel in front of it, and the ChatGPT connector URL is
`https://<tunnel host>/mcp/<token>`.

Remote access starts only on request. With the built-in tunnel, requests and replies pass through
Cloudflare and the connected service. Treat the full connector URL as a password and turn remote access
off when you finish. Use **New secret** if you have shared the address.

HTTP exposes only built-in campaign material, pack validation and public price and trade catalog
lookups. Only the local stdio connection can read existing packs, saved searches, stash-sized routes and
in-game OCR quotes, or save packs and Live Search files. To use a guide prepared via HTTP, import its JSON
in Exile Desk.
