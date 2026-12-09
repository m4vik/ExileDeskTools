/**
 * ExileDesk Trade's backend as Exile Desk's market source. The local server (server/main.ts) reads
 * Trade's `/api/exiledesk/prices` and `/api/exiledesk/series` and turns them into the shapes the
 * info bars, Vaal Street and flip ideas always read, so those screens did not change.
 *
 * Ids: Trade prices carry GGG metadata ids (`Metadata/Items/Currency/CurrencyModValues`); Exile Desk
 * matches currencies by the last path segment of that id, exactly as it did on its own archive.
 */
import {BAR_TARGETS, cleanBarPins, type BarItem, type BarRates, type ExchangeEntry} from './marketBar.ts';
import type {ItemSeries} from './flipIdeas.ts';

export type TradePrice = {id: string; name: string; metas: string[]; value_ex: number};
export type TradeSeries = {league: string; quote: string; latest: number; series: ItemSeries[]};

const lastSegment = (id: string) => id.split('/').at(-1) ?? id;
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const round4 = (v: number) => Number(v.toFixed(4));

/** Exalted value and Trade id per GGG id (last segment), from Trade's price list. */
export function priceIndex(prices: readonly TradePrice[]): Map<string, {id: string; value: number; name: string; meta: string}> {
  const out = new Map<string, {id: string; value: number; name: string; meta: string}>();
  for (const p of prices) {
    if (!positive(p.value_ex)) continue;
    for (const meta of p.metas ?? []) {
      const key = lastSegment(meta);
      if (!out.has(key)) out.set(key, {id: p.id, value: p.value_ex, name: p.name, meta});
    }
  }
  return out;
}

/** The Trade ids the ticker needs a trend for: the fixed targets and the pinned slots. */
export function barTradeIds(prices: readonly TradePrice[], pins: readonly string[]): string[] {
  const index = priceIndex(prices);
  const keys = [...BAR_TARGETS.map(t => t.gggId), ...cleanBarPins(pins).map(lastSegment)];
  return [...new Set(keys.map(k => index.get(k)?.id).filter((id): id is string => !!id))];
}

/**
 * The info-bar ticker: the fixed targets, their Chaos / Divine rates, and the pinned slots.
 * `moves` (Trade id → price an hour ago / price now, from /api/exiledesk/trend) is drawn on Trade's
 * smoothed pricing chain, so the arrow matches the value instead of one market's raw hourly print.
 */
export function barFromTrade(prices: readonly TradePrice[], moves: Readonly<Record<string, number>>, pins: readonly string[]):
  {items: BarItem[]; rates: BarRates; pinned: BarItem[]} {
  const index = priceIndex(prices);
  const item = (id: string, label: string, key: string): BarItem[] => {
    const p = index.get(key);
    if (!p) return [];
    const move = key === 'CurrencyAddModToRare' ? 1 : moves[p.id];
    const prevEx = positive(move) ? round4(p.value * move) : null;
    return [{id, label, name: p.name, priceEx: round4(p.value), prevEx}];
  };
  const items = BAR_TARGETS.flatMap(t => item(t.id, t.label, t.gggId));
  const find = (id: string) => items.find(i => i.id === id);
  const rates: BarRates = {
    chaos: find('chaos')?.priceEx ?? null,
    divine: find('divine')?.priceEx ?? null,
    prevChaos: find('chaos')?.prevEx ?? null,
    prevDivine: find('divine')?.prevEx ?? null,
  };
  const pinned = cleanBarPins(pins).flatMap(id => item(id, lastSegment(id), lastSegment(id)));
  return {items, rates, pinned};
}

/** Everything with an Exalted value, most traded against Exalted in the latest hour first. */
export function exchangeItemsFromTrade(prices: readonly TradePrice[], exSeries: TradeSeries | null): ExchangeEntry[] {
  const volume = new Map<string, number>();
  for (const s of exSeries?.series ?? []) {
    const last = s.points.at(-1);
    if (last && last.hour === exSeries!.latest) volume.set(lastSegment(s.item), last.amount);
  }
  const seen = new Set<string>();
  const out: ExchangeEntry[] = [];
  for (const p of prices) {
    if (!positive(p.value_ex)) continue;
    const meta = p.metas?.[0];
    if (!meta) continue;
    const key = lastSegment(meta);
    if (key === 'CurrencyAddModToRare' || seen.has(key)) continue;
    seen.add(key);
    out.push({id: meta.replace(/^Metadata\/Items\//i, ''), priceEx: round4(p.value_ex), volumeEx: Math.round(volume.get(key) ?? 0)});
  }
  return out.sort((a, b) => b.volumeEx - a.volumeEx || a.id.localeCompare(b.id));
}

/** Trade's league list (`/api/leagues`) as plain ids. */
export function leagueIds(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  return [...new Set(rows.map(r => String((r as {id?: unknown})?.id ?? '').trim()).filter(Boolean))];
}
