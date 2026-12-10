import {BAR_CURRENCIES, BAR_TARGETS, type BarCurrency} from './marketBar.ts';
import type {TradeSeries} from './tradeFeed.ts';

export type Quote<T extends string = BarCurrency> = {from: T; to: T; pay: number; receive: number; lots: number; gold: number};
export type Capital = {units: number; gold: number; goldPerUnit: number};
type Fill<T extends string> = {from: T; to: T; paid: number; received: number; gold: number; remaining: number};
export type Plan<T extends string = BarCurrency> = {steps: Fill<T>[]; spent: number; returned: number; profit: number; gold: number; net: number; roi: number; perThousand: number | null};
export type ArchiveRate = {from: BarCurrency; to: BarCurrency; rate: number; hour: number; units: number};
export type PlannerFeed = {league: string; rates: ArchiveRate[]};

// Directional inputs allow a maker's two different prices for one pair; an inverse
// archive average cannot establish either side of the current exchange book.
export const plannerPairs = BAR_CURRENCIES.flatMap(from =>
  BAR_CURRENCIES.filter(to => to !== from).map(to => ({from, to})));

export function plannerFeed(exalted: TradeSeries, chaos: TradeSeries): PlannerFeed {
  if (!exalted.league || exalted.league !== chaos.league || exalted.quote !== 'exalted' || chaos.quote !== 'chaos') {
    throw Error('Exchange snapshot changed. Refresh the planner to read the current league.');
  }
  const rates: ArchiveRate[] = [];
  for (const [feed, from, to] of [[exalted, 'chaos', 'exalted'], [exalted, 'divine', 'exalted'], [chaos, 'divine', 'chaos']] as const) {
    const meta = BAR_TARGETS.find(target => target.id === from)!.gggId;
    const series = feed.series.find(row => row.item.split('/').at(-1) === meta);
    const latest = series?.points.filter(p => Number.isSafeInteger(p.hour) && p.hour > 0 && p.hour <= feed.latest &&
      Number.isFinite(p.units) && p.units > 0 && Number.isFinite(p.amount) && p.amount > 0)
      .reduce<(typeof series.points)[number] | undefined>((a, b) => !a || b.hour > a.hour ? b : a, undefined);
    if (!latest) continue;
    const rate = latest.amount / latest.units;
    if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(1 / rate)) continue;
    rates.push({from, to, rate, hour: latest.hour, units: latest.units},
      {from: to, to: from, rate: 1 / rate, hour: latest.hour, units: latest.amount});
  }
  return {league: exalted.league, rates};
}

export function triangleSignal(rates: readonly ArchiveRate[], start: BarCurrency) {
  const others = BAR_CURRENCIES.filter(c => c !== start);
  const cycle = [start, ...others, start];
  const edges = cycle.slice(1).map((to, i) => rates.find(r => r.from === cycle[i] && r.to === to));
  if (edges.some(r => !r || r.hour !== edges[0]?.hour)) return null;
  const factor = edges.reduce((p, r) => p * r!.rate, 1);
  if (!Number.isFinite(factor) || factor <= 0) return null;
  return {hour: edges[0]!.hour, cycle: factor >= 1 ? cycle : cycle.reverse(), gap: (Math.max(factor, 1 / factor) - 1) * 100};
}

function isQuote(q: Quote) {
  return q.from !== q.to && [q.pay, q.receive, q.lots].every(n => Number.isSafeInteger(n) && n > 0) &&
    Number.isSafeInteger(q.gold) && q.gold >= 0;
}

// Size the route for the largest whole-unit payout that fits every quoted depth
// and the gold budget. An intermediate remainder stays in the player's inventory.
export function sizeExchangeRoute<T extends string>(edges: Quote<T>[], capital: Capital): Plan<T> | null {
  function fill(firstLots: number): Fill<T>[] | null {
    let gold = 0;
    let available = capital.units;
    const steps: Fill<T>[] = [];
    for (const [index, q] of edges.entries()) {
      const lots = index === 0 ? firstLots : Math.min(q.lots, Math.floor(available / q.pay));
      const paid = lots * q.pay;
      const received = lots * q.receive;
      const fee = lots * q.gold;
      gold += fee;
      if (gold > capital.gold || ![gold, received, paid].every(Number.isSafeInteger)) return null;
      steps.push({from: q.from, to: q.to, paid, received, gold: fee, remaining: available - paid});
      available = received;
    }
    return steps;
  }
  let lo = 0;
  let hi = Math.min(edges[0].lots, Math.floor(capital.units / edges[0].pay));
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2);
    if (fill(mid)) lo = mid;
    else hi = mid - 1;
  }
  const capacity = fill(lo);
  if (!capacity || !capacity.at(-1)!.received) return null;
  const returned = capacity.at(-1)!.received;
  // Multiple input sizes can produce the same payout after rounding. Keep the
  // smallest such size, so currency and gold are not spent on needless dust.
  hi = lo;
  lo = 1;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (fill(mid)!.at(-1)!.received === returned) hi = mid;
    else lo = mid + 1;
  }
  const steps = fill(lo)!;
  const gold = steps.reduce((sum, step) => sum + step.gold, 0);
  const spent = steps[0].paid;
  const profit = returned - spent;
  const goldValue = gold / capital.goldPerUnit;
  const net = profit - goldValue;
  const roi = 100 * net / (spent + goldValue);
  if (!Number.isFinite(roi)) return null;
  return {steps, spent, returned, profit, gold, net, roi, perThousand: gold ? 1000 * profit / gold : null};
}

export function planExchange(start: BarCurrency, quotes: readonly Quote[], capital: Capital): Plan[] {
  if (!Number.isSafeInteger(capital.units) || capital.units <= 0 || !Number.isSafeInteger(capital.gold) ||
      capital.gold < 0 || !Number.isFinite(capital.goldPerUnit) || capital.goldPerUnit <= 0) return [];
  const valid = quotes.filter(isQuote);
  const plans: Plan[] = [];
  for (const first of valid.filter(q => q.from === start)) {
    for (const next of valid.filter(q => q.from === first.to)) {
      if (next.to === start) {
        const plan = sizeExchangeRoute([first, next], capital);
        if (plan) plans.push(plan);
      } else {
        const last = valid.find(q => q.from === next.to && q.to === start);
        const plan = last && sizeExchangeRoute([first, next, last], capital);
        if (plan) plans.push(plan);
      }
    }
  }
  return plans.sort((a, b) => b.net - a.net || b.roi - a.roi);
}
