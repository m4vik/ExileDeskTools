/**
 * Market tools for the Exile Desk MCP: read-only views of ExileDesk Trade's local backend (prices,
 * uniques, arbitrage loops, conversions, history, movers, saved searches), the Exile Desk market
 * server (flip ideas) and the in-game Short Arbitrage captures. Nothing here writes anywhere: the
 * saved-search workspace is only ever read (a write probe once wiped the owner's searches).
 */
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {
  readShortBooks, scanShortRoutes, shortDirections, SHORT_BOOK_KEY, SHORT_CURRENCIES,
  type ShortCurrency, type ShortHoldings,
} from '../../shared/shortArbitrage.ts';

export type ToolResult = {content: {type: 'text'; text: string}[]; isError?: boolean};
export type AsyncTool = {
  name: string; description: string; inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>; runAsync: (args: Record<string, unknown>) => Promise<ToolResult>;
};

const text = (value: unknown, isError = false): ToolResult =>
  ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1)}], ...(isError ? {isError: true} : {})});
const READ_ONLY = {readOnlyHint: true, openWorldHint: false};

const tradeUrl = () => (process.env.EXILEDESK_TRADE_URL ?? 'http://127.0.0.1:8210').replace(/\/$/, '');
const marketUrl = () => (process.env.EXILE_DESK_MARKET_URL ?? 'http://127.0.0.1:4178').replace(/\/$/, '');
const TRADE_DOWN = 'ExileDesk Trade is not running, so market data is unavailable. Open Exile Desk (it starts Trade in the background) or start ExileDesk Trade, then try again.';
const MARKET_DOWN = 'The Exile Desk market server is not running. Open Exile Desk with the market server turned on (Settings), then try again.';

class ServiceError extends Error {}

async function getJson<T>(base: string, path: string, down: string, timeoutMs = 30_000, headers: Record<string, string> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(base + path, {headers: {Accept: 'application/json', ...headers}, signal: AbortSignal.timeout(timeoutMs)});
  } catch (error) {
    throw new ServiceError(error instanceof Error && error.name === 'TimeoutError' ? `${down} (no answer in ${timeoutMs / 1000} s)` : down);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new ServiceError(`${base.includes('8210') ? 'ExileDesk Trade' : 'Market server'} answered HTTP ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`);
  }
  return await res.json() as T;
}
const trade = <T>(path: string, timeoutMs?: number) => getJson<T>(tradeUrl(), path, TRADE_DOWN, timeoutMs);
const market = <T>(path: string) => getJson<T>(marketUrl(), path, MARKET_DOWN, 30_000,
  process.env.MARKET_TOKEN ? {Authorization: 'Bearer ' + process.env.MARKET_TOKEN} : {});

/** Round for chat: 3 significant decimals under 10, 2 under 1000, whole above. */
export function round(n: unknown): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 0 : abs >= 10 ? 2 : abs >= 1 ? 3 : 4;
  return Number(n.toFixed(digits));
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown, fallback: number, min = 1, max = 200) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

async function guard(run: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await run();
  } catch (error) {
    return text(error instanceof ServiceError ? error.message : `Failed: ${error instanceof Error ? error.message : String(error)}`, true);
  }
}

// ---- Server-sent events from Trade's route search --------------------------------------------------
type Loop = Record<string, unknown> & {id?: string; steps?: Record<string, unknown>[]; score?: number};

async function routeSearch(params: URLSearchParams, timeoutMs = 90_000): Promise<{meta: unknown; routes: Loop[]; done: Record<string, unknown> | null}> {
  let res: Response;
  try {
    res = await fetch(`${tradeUrl()}/api/routes/stream?${params}`, {headers: {Accept: 'text/event-stream'}, signal: AbortSignal.timeout(timeoutMs)});
  } catch {
    throw new ServiceError(TRADE_DOWN);
  }
  if (!res.ok || !res.body) throw new ServiceError(`ExileDesk Trade answered HTTP ${res.status} to the route search`);
  const routes: Loop[] = [];
  let meta: unknown = null;
  let done: Record<string, unknown> | null = null;
  const decoder = new TextDecoder();
  let buffer = '';
  const reader = res.body.getReader();
  try {
    while (!done) {
      const {value, done: ended} = await reader.read();
      if (ended) break;
      buffer += decoder.decode(value, {stream: true}).replace(/\r\n/g, '\n');
      let cut;
      while ((cut = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const event = /^event: (.*)$/m.exec(block)?.[1]?.trim();
        const data = block.split('\n').filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n');
        if (!event || !data) continue;
        const payload = JSON.parse(data);
        if (event === 'meta') meta = payload;
        else if (event === 'routes' && Array.isArray(payload)) routes.push(...payload);
        else if (event === 'scores') {
          for (const loop of routes) if (loop.id && payload?.[loop.id] != null) loop.score = payload[loop.id];
        } else if (event === 'error') throw new ServiceError(`Route search failed: ${payload?.error ?? 'unknown error'}`);
        else if (event === 'done') done = payload ?? {};
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return {meta, routes, done};
}

function loopView(loop: Loop) {
  const steps = (loop.steps ?? []).map(step => {
    const from = str(step.from_name) || str(step.from), to = str(step.to_name) || str(step.to);
    return step.kind === 'recipe'
      ? `${str((step.meta as {name?: string} | undefined)?.name) || 'Recipe'}: ${round(step.in)} ${from} → ${round(step.out)} ${to}`
      : `Buy ${round(step.out)} ${to} with ${round(step.in)} ${from} (rate ${round(step.rate)}, ${step.gold ? `${round(step.gold)} gold` : 'no gold'})`;
  });
  return {
    loop: Array.isArray(loop.path_names) ? (loop.path_names as string[]).join(' → ') : undefined,
    start: str(loop.start_name) || str(loop.start),
    needs: round(loop.start_amount), ends_with: round(loop.end_amount),
    profit: round(loop.margin), profit_pct: round(loop.margin_pct),
    gold: loop.gold_free ? 0 : round(loop.gold), fill_hours: round(loop.fill_hours), steps,
  };
}

// ---- Short Arbitrage captures (Exile Desk's desk.sqlite, read only) -----------------------------------
function profileDir() {
  if (process.env.EXILE_DESK_PROFILE) return process.env.EXILE_DESK_PROFILE;
  const appData = process.env.APPDATA ?? join(homedir(), '.config');
  return join(appData, 'work.exiledesk.personal');
}

async function readCaptures(): Promise<unknown> {
  const file = join(profileDir(), 'desk.sqlite');
  if (!existsSync(file)) return [];
  const {DatabaseSync} = await import('node:sqlite');
  const db = new DatabaseSync(file, {readOnly: true});
  try {
    const row = db.prepare('SELECT v FROM kv WHERE k = ? AND length(v) <= 524288').get(SHORT_BOOK_KEY) as {v?: string} | undefined;
    return row?.v ? JSON.parse(row.v) : [];
  } finally {
    db.close();
  }
}

const CURRENCY_ARG: Record<string, ShortCurrency> = {exalted: 'Exalted Orb', chaos: 'Chaos Orb', divine: 'Divine Orb'};

export const marketTools: AsyncTool[] = [
  {
    name: 'market_status',
    description: 'Market feed state from ExileDesk Trade: the selected league, reference currency, how fresh the exchange data is, and whether history is still syncing. Call this first when the user asks about prices or arbitrage.',
    inputSchema: {type: 'object', properties: {}}, annotations: READ_ONLY,
    runAsync: () => guard(async () => {
      const s = await trade<Record<string, unknown>>('/api/status', 15_000);
      const pick = (o: unknown, keys: string[]) => Object.fromEntries(keys.filter(k => o && typeof o === 'object' && k in o).map(k => [k, (o as Record<string, unknown>)[k]]));
      return text({league: s.league, reference: s.reference, digest: pick(s.digest, ['state', 'behind_h', 'backfilling', 'last_hour']),
        orderbook: pick(s.orderbook, ['feed', 'state'])});
    }),
  },
  {
    name: 'get_currency_prices',
    description: 'Current Currency Exchange prices in Exalted Orbs for the selected league (from the live exchange graph). Filter by a name substring, e.g. "omen" or "divine". Returns name and value in Exalted.',
    inputSchema: {type: 'object', properties: {name: {type: 'string', description: 'Case-insensitive substring of the item name'}, limit: {type: 'number', description: 'Max rows (default 30)'}}},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const data = await trade<{league?: string; prices?: Record<string, unknown>[]}>('/api/exiledesk/prices', 60_000);
      const want = str(args.name).toLowerCase();
      const rows = (data.prices ?? []).map(row => ({name: str(row.name) || str(row.text) || str(row.id), exalted: round(row.value_ex)}))
        .filter(row => !want || row.name.toLowerCase().includes(want))
        .sort((a, b) => (b.exalted ?? 0) - (a.exalted ?? 0));
      return text({league: data.league, count: rows.length, prices: rows.slice(0, num(args.limit, 30))});
    }),
  },
  {
    name: 'get_unique_prices',
    description: 'Unique item prices (Exalted, from poe2scout via ExileDesk Trade) for the selected league. Filter by name substring, category (accessory, armour, weapon, jewel, flask, map, sanctum) and a minimum price; sorted by price, highest first. Shows listed quantity as a liquidity hint.',
    inputSchema: {type: 'object', properties: {
      name: {type: 'string'}, category: {type: 'string'}, min_exalted: {type: 'number'}, limit: {type: 'number', description: 'Max rows (default 25)'},
    }},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const data = await trade<{league?: string; stale?: boolean; items?: Record<string, unknown>[]} | Record<string, unknown>[]>('/api/uniques', 60_000);
      const items = (Array.isArray(data) ? data : data.items ?? []) as Record<string, unknown>[];
      const name = str(args.name).toLowerCase(), category = str(args.category).toLowerCase();
      const min = typeof args.min_exalted === 'number' ? args.min_exalted : 0;
      const rows = items.filter(item => (!name || str(item.name).toLowerCase().includes(name))
        && (!category || str(item.category).toLowerCase().includes(category)) && Number(item.price_ex ?? 0) >= min)
        .sort((a, b) => Number(b.price_ex ?? 0) - Number(a.price_ex ?? 0))
        .map(item => ({name: item.name, base: item.base, category: item.category, exalted: round(item.price_ex), listed: item.quantity ?? null}));
      return text({...(Array.isArray(data) ? {} : {league: data.league, stale: data.stale ?? false}), count: rows.length, uniques: rows.slice(0, num(args.limit, 25))});
    }),
  },
  {
    name: 'find_arbitrage_loops',
    description: 'Market arbitrage: profitable Currency Exchange loops from ExileDesk Trade\'s route search, sized to the currency the user holds in Trade (Stash). Each loop lists every step, profit, gold cost and estimated fill time. Uses hourly market data, not live in-game quotes (for those, use short_arbitrage).',
    inputSchema: {type: 'object', properties: {
      start: {type: 'string', description: 'Start currency ids, comma separated (e.g. "exalted" or "divine,chaos"); omit for everything held'},
      limit: {type: 'number', description: 'Loops to return (default 8, max 25)'},
      min_margin_pct: {type: 'number'}, max_gold: {type: 'number'}, max_fill_hours: {type: 'number'},
    }},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const params = new URLSearchParams();
      for (const key of ['start', 'min_margin_pct', 'max_gold', 'max_fill_hours'] as const) {
        if (args[key] !== undefined && args[key] !== '') params.set(key, String(args[key]));
      }
      const {routes, done} = await routeSearch(params);
      const limit = num(args.limit, 8, 1, 25);
      const order = Array.isArray(done?.order) ? done.order as string[] : null;
      const ranked = order ? order.map(id => routes.find(loop => loop.id === id)).filter((loop): loop is Loop => !!loop)
        : [...routes].sort((a, b) => Number(b.score ?? 0) - Number(a.score ?? 0));
      return text({found: routes.length, loops: (ranked.length ? ranked : routes).slice(0, limit).map(loopView),
        note: routes.length ? 'Amounts are whole-exchange estimates; check each ratio in game before placing the order.' : 'No loop clears the saved Arbitrage filters right now.'});
    }),
  },
  {
    name: 'convert_currency',
    description: 'Cheapest way to turn one currency into another across the exchange (may go through other currencies), compared with the direct market and the loss. Ids like "divine", "exalted", "chaos".',
    inputSchema: {type: 'object', properties: {have: {type: 'string'}, want: {type: 'string'}, amount: {type: 'number'}}, required: ['have', 'want']},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const params = new URLSearchParams({have: str(args.have), want: str(args.want)});
      if (typeof args.amount === 'number') params.set('amount', String(args.amount));
      const data = await trade<Record<string, unknown>>(`/api/convert?${params}`, 60_000);
      return text(JSON.parse(JSON.stringify(data, (_k, v) => (typeof v === 'number' ? round(v) : v))));
    }),
  },
  {
    name: 'get_market_history',
    description: 'Price history of one exchange pair (hourly digest plus recent live order book), e.g. a="divine", b="exalted". Returns compact points: time and rate.',
    inputSchema: {type: 'object', properties: {a: {type: 'string'}, b: {type: 'string'}, hours: {type: 'number', description: 'Window in hours (default 72, max 720)'}}, required: ['a', 'b']},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const params = new URLSearchParams({a: str(args.a), b: str(args.b), hours: String(num(args.hours, 72, 1, 720))});
      const data = await trade<{digest?: unknown; live?: unknown}>(`/api/market/history?${params}`, 60_000);
      // Keep at most ~60 points per series: chat needs the shape, not every hour.
      const thin = (series: unknown) => {
        const list = Array.isArray(series) ? series : Array.isArray((series as {points?: unknown[]})?.points) ? (series as {points: unknown[]}).points : [];
        const step = Math.max(1, Math.ceil(list.length / 60));
        return JSON.parse(JSON.stringify(list.filter((_, i) => i % step === 0 || i === list.length - 1), (_k, v) => (typeof v === 'number' ? round(v) : v)));
      };
      return text({a: args.a, b: args.b, digest: thin(data.digest), live: thin(data.live)});
    }),
  },
  {
    name: 'get_movers',
    description: 'Biggest price movers (gainers and crashers) across the market over a window, in the league base currency.',
    inputSchema: {type: 'object', properties: {window_h: {type: 'number', description: 'Hours (default 24)'}, n: {type: 'number', description: 'Per direction (default 10)'}, dir: {type: 'string', enum: ['both', 'up', 'down']}}},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const params = new URLSearchParams({window_h: String(num(args.window_h, 24, 1, 720)), n: String(num(args.n, 10, 1, 50)),
        dir: ['up', 'down'].includes(str(args.dir)) ? str(args.dir) : 'both'});
      const data = await trade<unknown>(`/api/movers?${params}`, 60_000);
      return text(JSON.parse(JSON.stringify(data, (_k, v) => (typeof v === 'number' ? round(v) : v))));
    }),
  },
  {
    name: 'list_saved_searches',
    description: 'The user\'s saved trade searches in ExileDesk Trade (folders, names, which are live). Read only: this tool cannot change searches; to add searches the user imports a workspace file in Trade (Settings → Trading → Workspace).',
    inputSchema: {type: 'object', properties: {}}, annotations: READ_ONLY,
    runAsync: () => guard(async () => {
      const doc = await trade<{tree?: unknown[]; doc?: {tree?: unknown[]}}>('/api/trading/workspace', 15_000);
      const tree = (doc.tree ?? doc.doc?.tree ?? []) as Record<string, unknown>[];
      const out: {folder: string; name: string; live: boolean; linked: boolean}[] = [];
      const walk = (nodes: Record<string, unknown>[], path: string[]) => {
        for (const node of nodes) {
          if (node.kind === 'folder') {
            if (!node.sys) walk((node.children ?? []) as Record<string, unknown>[], [...path, str(node.name)]);
          } else if (node.kind === 'search') {
            out.push({folder: path.join(' / '), name: str(node.name), live: node.armed === true, linked: !!node.slug});
          }
        }
      };
      walk(tree, []);
      return text({searches: out.length, live: out.filter(s => s.live).length, list: out.slice(0, 200)});
    }),
  },
  {
    name: 'get_flip_ideas',
    description: 'Flip ideas from Exile Desk\'s market archive: items that swing between a low and a high price within a day ("short") or moved over the week ("long"), priced in the chosen currency.',
    inputSchema: {type: 'object', properties: {quote: {type: 'string', enum: ['chaos', 'divine', 'exalted']}, limit: {type: 'number', description: 'Per list (default 10)'}}},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const quote = ['chaos', 'divine', 'exalted'].includes(str(args.quote)) ? str(args.quote) : 'exalted';
      const data = await market<Record<string, unknown>>(`/v1/market/flips?quote=${quote}`);
      const limit = num(args.limit, 10, 1, 40);
      const cut = (list: unknown) => (Array.isArray(list) ? list.slice(0, limit) : []);
      return text(JSON.parse(JSON.stringify({league: data.league, quote, days: data.days, short: cut(data.short), long: cut(data.long)},
        (_k, v) => (typeof v === 'number' ? round(v) : v))));
    }),
  },
  {
    name: 'short_arbitrage',
    description: 'Short (in-game) arbitrage from the Currency Exchange rates the user read in game with Exile Desk\'s Vaal Street panel in the last 3 minutes. Finds loops of up to 3-4 orders through Exalted, Chaos, Divine and at most one item (e.g. Divine → Omen of Light → Chaos → Divine), sized to the holdings and gold budget, with each step as "I have X → I want Y". Also lists which rate directions still need reading.',
    inputSchema: {type: 'object', properties: {
      holdings: {type: 'object', description: 'Whole amounts the user can use', properties: {exalted: {type: 'number'}, chaos: {type: 'number'}, divine: {type: 'number'}}},
      gold: {type: 'number', description: 'Gold budget for fees (default 200000)'},
      gold_per_exalted: {type: 'number', description: 'What 1 Exalted is worth in gold to the user; with it, profit is after gold'},
      start: {type: 'string', enum: ['exalted', 'chaos', 'divine'], description: 'Only loops starting and ending in this currency'},
      item: {type: 'string', description: 'Only loops through this exchange item (exact English name)'},
      max_legs: {type: 'number', enum: [3, 4]}, limit: {type: 'number', description: 'Loops to return (default 5)'},
    }},
    annotations: READ_ONLY,
    runAsync: args => guard(async () => {
      const status = await trade<{league?: string}>('/api/status', 15_000);
      const league = str(status.league);
      if (!league) return text('ExileDesk Trade has no league selected.', true);
      const books = readShortBooks(await readCaptures());
      const fees = await trade<{fees?: Record<string, number>}>('/api/exiledesk/exchange-fees', 15_000).then(f => f.fees ?? {}).catch(() => ({}));
      const given = (args.holdings ?? {}) as Record<string, unknown>;
      const holdings = Object.fromEntries(SHORT_CURRENCIES.map(name => {
        const key = Object.keys(CURRENCY_ARG).find(k => CURRENCY_ARG[k] === name)!;
        const value = Number(given[key] ?? 0);
        return [name, Number.isSafeInteger(value) && value > 0 ? value : 0];
      })) as ShortHoldings;
      if (!SHORT_CURRENCIES.some(name => holdings[name] > 0)) return text('Give holdings, e.g. {"exalted": 1000, "divine": 5}.', true);
      const now = Date.now();
      const item = str(args.item);
      const routes = scanShortRoutes(books, league, {
        start: CURRENCY_ARG[str(args.start)] ?? '', item, holdings,
        gold: num(args.gold, 200_000, 0, Number.MAX_SAFE_INTEGER), goldPerExalted: typeof args.gold_per_exalted === 'number' ? args.gold_per_exalted : null,
        maxLegs: args.max_legs === 3 ? 3 : 4,
      }, fees, now);
      const directions = shortDirections(books, league, item, now);
      const age = (at: number) => `${Math.max(0, Math.round((now - at) / 1000))}s`;
      return text({
        league, captures: books.filter(book => book.league === league).length,
        loops: routes.slice(0, num(args.limit, 5, 1, 20)).map(route => ({
          loop: route.assets.join(' → '), start: route.start, uses: route.plan.spent, returns: route.plan.returned,
          gain: round(route.gain), gain_after_gold: route.net !== null, gain_exalted: round(route.gainEx),
          gold: route.goldKnown ? route.plan.gold : 'unknown fee', roi_pct: round(route.plan.roi),
          steps: route.plan.steps.map((step, i) => `I have ${step.paid} ${step.from} → I want ${step.received} ${step.to} (lot ${route.quotes[i].pay}:${route.quotes[i].receive}, stock ${route.quotes[i].stock}, read ${age(route.ages[i])} ago${step.remaining ? `, ${step.remaining} left over` : ''})`),
        })),
        need_reading: directions.filter(d => !d.fresh).map(d => `${d.from} → ${d.to}${d.book ? ' (stale)' : ''}`),
        note: routes.length ? 'Profitable loops first. Check every ratio in game before placing the order.'
          : 'No loop fits. Read the missing directions in game (Vaal Street, hold Alt over Market Ratio): one read covers both directions of a pair.',
      });
    }),
  },
];
