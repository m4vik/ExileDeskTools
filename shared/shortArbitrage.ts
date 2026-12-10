import {sizeExchangeRoute, type Plan, type Quote} from './exchangePlanner.ts';
import type {BookRow} from './vaalStreet.ts';

export const SHORT_BOOK_KEY = 'short-exchange-books-v1';
export const SHORT_BOOK_EVENT = 'short-exchange-books-changed';
export const SHORT_BOOK_AGE_MS = 3 * 60_000;
export const SHORT_CURRENCIES = ['Exalted Orb', 'Chaos Orb', 'Divine Orb'] as const;
export type ShortCurrency = typeof SHORT_CURRENCIES[number];
export type ShortLevel = {pay: number; receive: number; stock: number};
export type ShortBook = {league: string; from: string; to: string; at: number; levels: ShortLevel[]};
export type GoldFees = {fees: Record<string, number>; version?: string | null};

const isCore = (name: string) => SHORT_CURRENCIES.some(currency => currency === name);
const positiveInt = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const pair = (from: string, to: string) => JSON.stringify([from, to]);

function wholeRatio(want: number, have: number) {
  if (!Number.isFinite(want) || !Number.isFinite(have) || want <= 0 || have <= 0) return null;
  for (let scale = 1; scale <= 10_000; scale *= 10) {
    const receive = Math.round(want * scale), pay = Math.round(have * scale);
    if (!positiveInt(receive) || !positiveInt(pay) ||
        Math.abs(receive - want * scale) > 1e-8 || Math.abs(pay - have * scale) > 1e-8) continue;
    let a = receive, b = pay;
    while (b) [a, b] = [b, a % b];
    return {pay: pay / a, receive: receive / a};
  }
  return null;
}

/** Available Trades are quoted in I want : I have, with stock in units received by this order. */
export function shortBook(league: string, have: string, want: string, rows: readonly BookRow[], at: number): ShortBook | null {
  if (!league || !have || !want || have === want || !positiveInt(at) || ![have, want].some(isCore)) return null;
  if (!rows.some(row => Number.isSafeInteger(row.stock) && wholeRatio(row.want, row.have))) return null;
  const levels = rows.flatMap(row => {
    if (row.worse || !positiveInt(row.stock)) return [];
    const ratio = wholeRatio(row.want, row.have);
    return ratio && row.stock >= ratio.receive ? [{...ratio, stock: row.stock}] : [];
  }).sort((a, b) => a.pay / a.receive - b.pay / b.receive).slice(0, 6);
  return {league, from: have, to: want, at, levels};
}

/**
 * One read gives both directions of a pair. Available Trades are the orders "I have → I want" fills
 * now. Competing Trades are other players giving what I have for what I want: those are exactly the
 * orders the reverse direction (I have → I want swapped) fills now. They are shown in the same
 * "I want : I have" order, so for the reverse the two sides swap; their Stock counts what they offer,
 * which is what the reverse receives.
 */
export function shortBooksOfRead(league: string, have: string, want: string, available: readonly BookRow[],
  competing: readonly BookRow[], at: number): ShortBook[] {
  const forward = shortBook(league, have, want, available, at);
  const reverse = shortBook(league, want, have, competing.map(row => ({...row, want: row.have, have: row.want})), at);
  return [forward, reverse].filter((book): book is ShortBook => book !== null);
}

/** Keep the latest reliable observation for each directed pair in each league. */
export function saveShortBook(saved: readonly ShortBook[], next: ShortBook): ShortBook[] {
  const match = (book: ShortBook) => book.league === next.league && book.from === next.from && book.to === next.to;
  if (saved.some(book => match(book) && book.at >= next.at)) return [...saved];
  return [next, ...saved.filter(book => !match(book))].sort((a, b) => b.at - a.at).slice(0, 180);
}

export function readShortBooks(value: unknown): ShortBook[] {
  if (!Array.isArray(value)) return [];
  return value.filter((book): book is ShortBook => book && typeof book.league === 'string' &&
    typeof book.from === 'string' && typeof book.to === 'string' && book.from !== book.to && positiveInt(book.at) &&
    Array.isArray(book.levels) && book.levels.length <= 6 &&
    book.levels.every((level: ShortLevel) => level && positiveInt(level.pay) && positiveInt(level.receive) &&
      positiveInt(level.stock) && level.stock >= level.receive)).slice(0, 180);
}

export function freshShortBook(book: ShortBook, now: number): boolean {
  return book.at <= now && now - book.at <= SHORT_BOOK_AGE_MS;
}

export type ShortBudget = {units: number; gold: number; goldPerUnit?: number};
export type ShortPlan = {
  assets: string[]; quotes: ShortLevel[]; ages: number[]; plan: Plan<string>;
  goldKnown: boolean; net: number | null;
};

/** Compare closed two- and three-order paths with at most one item besides the three settlement currencies. */
export function scanShortArbitrage(books: readonly ShortBook[], league: string, start: ShortCurrency, item: string,
  budget: ShortBudget, fees: GoldFees['fees'], now: number): ShortPlan[] {
  if (!positiveInt(budget.units) || !Number.isSafeInteger(budget.gold) || budget.gold < 0 || !league) return [];
  const usable = books.filter(book => book.league === league && book.levels.length && freshShortBook(book, now));
  const byPair = new Map(usable.map(book => [pair(book.from, book.to), book]));
  const outgoing = new Map<string, ShortBook[]>();
  for (const book of usable) {
    const list = outgoing.get(book.from) ?? [];
    list.push(book);
    outgoing.set(book.from, list);
  }
  const goldPerUnit = Number.isFinite(budget.goldPerUnit) && budget.goldPerUnit! > 0 ? budget.goldPerUnit! : null;
  const score = (result: ShortPlan) => result.net ?? result.plan.profit;
  const compare = (a: ShortPlan, b: ShortPlan) =>
    Number(b.goldKnown) - Number(a.goldKnown) || score(b) - score(a) || a.plan.gold - b.plan.gold || a.plan.spent - b.plan.spent;
  const results: ShortPlan[] = [];

  function addPath(path: ShortBook[]) {
    const assets = [start, ...path.map(book => book.to)];
    const commodities = assets.filter(name => !isCore(name));
    if (commodities.length > 1 || (item && !commodities.includes(item))) return;
    const fee = path.map(book => Object.hasOwn(fees, book.to) && Number.isSafeInteger(fees[book.to]) && fees[book.to] >= 0
      ? fees[book.to] : null);
    const goldKnown = fee.every(value => value !== null);
    const capacity = {units: budget.units, gold: budget.gold, goldPerUnit: goldPerUnit ?? Infinity};
    let best: ShortPlan | undefined;

    // Test separately quoted tiers. Summed “this price or worse” rows and deeper stock at a better ratio are excluded.
    function tryLevels(levels: ShortLevel[]) {
      if (levels.length < path.length) {
        for (const level of path[levels.length].levels) tryLevels([...levels, level]);
        return;
      }
      const quotes: Quote<string>[] = levels.map((level, index) => ({
        from: path[index].from, to: path[index].to, pay: level.pay, receive: level.receive,
        lots: Math.floor(level.stock / level.receive), gold: (fee[index] ?? 0) * level.receive,
      }));
      if (quotes.some(quote => !Number.isSafeInteger(quote.gold))) return;
      const plan = sizeExchangeRoute(quotes, capacity);
      if (!plan) return;
      const result = {assets, quotes: levels, ages: path.map(book => book.at), plan, goldKnown,
        net: goldKnown && goldPerUnit !== null ? plan.net : null};
      if (!best || compare(result, best) < 0) best = result;
    }

    tryLevels([]);
    if (best) results.push(best);
  }

  for (const first of outgoing.get(start) ?? []) {
    for (const second of outgoing.get(first.to) ?? []) {
      if (second.to === start) addPath([first, second]);
      else {
        const last = byPair.get(pair(second.to, start));
        if (last) addPath([first, second, last]);
      }
    }
  }
  return results.sort(compare);
}

// ---- Route board: every start currency, up to four orders, one comparable value -------------------

/** Value of one unit of each settlement currency in Exalted, from the freshest captured base pairs. */
export type ShortValues = Record<ShortCurrency, number | null>;
export type ShortHoldings = Record<ShortCurrency, number>;
export type ShortRouteOptions = {
  /** '' = every currency with a holding. */
  start: ShortCurrency | '';
  /** '' = any scanned item, and pure currency triangles. */
  item: string;
  holdings: ShortHoldings;
  gold: number;
  /** Gold per Exalted the player would pay; null leaves gold out of the profit. */
  goldPerExalted: number | null;
  maxLegs: 2 | 3 | 4;
};
export type ShortRoute = ShortPlan & {
  start: ShortCurrency;
  /** Profit after gold when gold is valued, otherwise before it, in the start currency. */
  gain: number;
  /** `gain` in Exalted (null without a captured base rate). */
  gainEx: number | null;
  /** Gain per 1000 gold spent, in Exalted. */
  perThousandGold: number | null;
};

const bestRate = (book: ShortBook) => {
  const level = book.levels[0];
  return level ? level.receive / level.pay : null;
};

/** Exalted per unit, the midpoint of both captured directions when both exist. */
export function shortValues(books: readonly ShortBook[], league: string, now: number): ShortValues {
  const fresh = books.filter(book => book.league === league && book.levels.length && freshShortBook(book, now));
  const direct = (from: ShortCurrency, to: ShortCurrency) => {
    const forward = fresh.find(book => book.from === from && book.to === to);
    const back = fresh.find(book => book.from === to && book.to === from);
    const quotes = [forward && bestRate(forward), back && bestRate(back) && 1 / bestRate(back)!]
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0);
    // A geometric mean keeps a wide spread symmetric between the two directions.
    return quotes.length ? Math.exp(quotes.reduce((sum, q) => sum + Math.log(q), 0) / quotes.length) : null;
  };
  const ex = 'Exalted Orb', chaos = 'Chaos Orb', div = 'Divine Orb';
  let divine = direct(div, ex), chaosEx = direct(chaos, ex);
  const divChaos = direct(div, chaos);
  if (divine === null && chaosEx !== null && divChaos !== null) divine = divChaos * chaosEx;
  if (chaosEx === null && divine !== null && divChaos !== null) chaosEx = divine / divChaos;
  return {[ex]: 1, [chaos]: chaosEx, [div]: divine} as ShortValues;
}

/** Comparable value first (Exalted), known gold before unknown, then cheaper in gold. */
export function compareShortRoutes(a: ShortRoute, b: ShortRoute): number {
  const value = (route: ShortRoute) => route.gainEx ?? route.plan.roi / 100;
  return Number(b.goldKnown) - Number(a.goldKnown) || value(b) - value(a) || a.plan.gold - b.plan.gold || a.plan.spent - b.plan.spent;
}

/** Closed loops from each start currency through at most one item, sized to the holdings and gold. */
export function scanShortRoutes(books: readonly ShortBook[], league: string, options: ShortRouteOptions,
  fees: GoldFees['fees'], now: number): ShortRoute[] {
  if (!league || !Number.isSafeInteger(options.gold) || options.gold < 0) return [];
  const usable = books.filter(book => book.league === league && book.levels.length && freshShortBook(book, now));
  const outgoing = new Map<string, ShortBook[]>();
  for (const book of usable) outgoing.set(book.from, [...outgoing.get(book.from) ?? [], book]);
  const values = shortValues(books, league, now);
  const goldPerEx = options.goldPerExalted && options.goldPerExalted > 0 ? options.goldPerExalted : null;
  const routes: ShortRoute[] = [];

  function size(path: ShortBook[], start: ShortCurrency) {
    const assets = [start, ...path.map(book => book.to)];
    const fee = path.map(book => Object.hasOwn(fees, book.to) && Number.isSafeInteger(fees[book.to]) && fees[book.to] >= 0
      ? fees[book.to] : null);
    const goldKnown = fee.every(value => value !== null);
    const value = values[start];
    // Gold per unit of the start currency: gold per Exalted × Exalted per unit.
    const goldPerUnit = goldPerEx !== null && value ? goldPerEx * value : null;
    const capacity = {units: options.holdings[start], gold: options.gold, goldPerUnit: goldPerUnit ?? Infinity};
    // Each order is placed at one ratio. Deep books are cut to their best levels so four legs stay quick.
    const depth = path.length >= 4 ? 3 : path.length === 3 ? 4 : 6;
    let best: ShortRoute | undefined;
    const tryLevels = (levels: ShortLevel[]) => {
      if (levels.length < path.length) {
        for (const level of path[levels.length].levels.slice(0, depth)) tryLevels([...levels, level]);
        return;
      }
      const quotes: Quote<string>[] = levels.map((level, index) => ({
        from: path[index].from, to: path[index].to, pay: level.pay, receive: level.receive,
        lots: Math.floor(level.stock / level.receive), gold: (fee[index] ?? 0) * level.receive,
      }));
      if (quotes.some(quote => !Number.isSafeInteger(quote.gold))) return;
      const plan = sizeExchangeRoute(quotes, capacity);
      if (!plan) return;
      const net = goldKnown && goldPerUnit !== null ? plan.net : null;
      const gain = net ?? plan.profit;
      const gainEx = value ? gain * value : null;
      const route: ShortRoute = {assets, quotes: levels, ages: path.map(book => book.at), plan, goldKnown, net, start, gain, gainEx,
        perThousandGold: gainEx !== null && goldKnown && plan.gold > 0 ? 1000 * gainEx / plan.gold : null};
      if (!best || compareShortRoutes(route, best) < 0) best = route;
    };
    tryLevels([]);
    if (best) routes.push(best);
  }

  const starts = options.start ? [options.start] : [...SHORT_CURRENCIES];
  for (const start of starts) {
    if (!positiveInt(options.holdings[start])) continue;
    const walk = (path: ShortBook[], seen: Set<string>) => {
      const at = path.length ? path.at(-1)!.to : start;
      for (const book of outgoing.get(at) ?? []) {
        if (book.to === start) {
          const items = path.map(step => step.to).filter(name => !isCore(name));
          if (path.length >= 1 && (!options.item || items.includes(options.item))) size([...path, book], start);
          continue;
        }
        // Room for this order and the one back to the start; one item at most.
        if (seen.has(book.to) || path.length + 2 > options.maxLegs) continue;
        if (!isCore(book.to) && [...seen].some(name => !isCore(name))) continue;
        walk([...path, book], new Set([...seen, book.to]));
      }
    };
    walk([], new Set([start]));
  }
  return routes.sort(compareShortRoutes);
}

export type ShortDirection = {from: string; to: string; book: ShortBook | null; fresh: boolean};

/** The directions a scan needs: the six between the settlement currencies, then the item's six. */
export function shortDirections(books: readonly ShortBook[], league: string, item: string, now: number): ShortDirection[] {
  const pairs: [string, string][] = [];
  for (const from of SHORT_CURRENCIES) for (const to of SHORT_CURRENCIES) if (from !== to) pairs.push([from, to]);
  if (item) for (const currency of SHORT_CURRENCIES) pairs.push([currency, item], [item, currency]);
  return pairs.map(([from, to]) => {
    const book = books.find(entry => entry.league === league && entry.from === from && entry.to === to) ?? null;
    return {from, to, book, fresh: !!book && book.levels.length > 0 && freshShortBook(book, now)};
  });
}
