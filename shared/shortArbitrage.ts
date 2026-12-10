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
