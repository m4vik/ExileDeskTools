import type {ShortBook} from '../shared/shortArbitrage';
import type {GridRow} from '../shared/vaalStreet';
import type {MarketPayload} from './vaalStreetPanel';

/**
 * Browser preview of the panel (`?vaalstreet&demo`): the market read of a real exchange (I want Chaos,
 * I have Divine), as the grid reader returns it, with two unsure rows.
 */
const row = (y: number, table: 'available' | 'competing', ratios: string[], stock: number, extra: Partial<GridRow> = {}): GridRow => ({
  y0: y, y1: y + 12, kind: 'row', table, ratios, stock, worse: false, sure: true, text: '', marks: [], ...extra,
});
const line = (y: number, kind: 'title' | 'header'): GridRow => ({y0: y, y1: y + 14, kind, table: null, ratios: [], stock: null, worse: false, sure: true, text: '', marks: []});

export const DEMO_MARKET: MarketPayload = {
  words: [], passes: [], calibrated: true, wantName: 'Chaos Orb', haveName: 'Divine Orb', error: null,
  grid: {
    width: 216, height: 400, split: 93, splitFound: true, digitHeight: 12, millis: 310, image: null,
    rows: [
      line(6, 'title'), line(34, 'header'),
      row(58, 'available', ['6:1'], 603), row(82, 'available', ['5.50:1'], 5500), row(104, 'available', ['510:1'], 51, {sure: false}),
      row(128, 'available', ['5:1'], 2140), row(150, 'available', ['4.44:1'], 200), row(172, 'available', ['4.44:1'], 81021, {worse: true}),
      line(202, 'title'), line(228, 'header'),
      row(252, 'competing', ['780:1'], 445, {sure: false}), row(274, 'competing', ['8:1'], 2025), row(296, 'competing', ['9:1'], 1096),
      row(320, 'competing', ['10:1'], 5126), row(342, 'competing', ['11:1'], 2162), row(366, 'competing', ['11:1'], 2575, {worse: true}),
    ],
  },
};

/** Short Arbitrage preview: base rates and an Omen of Light read seconds apart. */
export function demoShortBooks(now: number): ShortBook[] {
  const league = 'Standard', ex = 'Exalted Orb', chaos = 'Chaos Orb', div = 'Divine Orb', omen = 'Omen of Light';
  const book = (from: string, to: string, levels: ShortBook['levels'], ago: number): ShortBook => ({league, from, to, at: now - ago * 1000, levels});
  return [
    book(div, ex, [{pay: 1, receive: 400, stock: 24_000}], 70), book(ex, div, [{pay: 405, receive: 1, stock: 60}], 64),
    book(chaos, ex, [{pay: 1, receive: 30, stock: 27_000}], 58), book(ex, chaos, [{pay: 31, receive: 1, stock: 900}], 52),
    book(div, chaos, [{pay: 1, receive: 13, stock: 500}], 40), book(chaos, div, [{pay: 13, receive: 1, stock: 40}], 35),
    book(div, omen, [{pay: 10, receive: 1, stock: 5}, {pay: 21, receive: 2, stock: 12}], 20),
    book(omen, chaos, [{pay: 1, receive: 150, stock: 1500}], 12), book(omen, div, [{pay: 1, receive: 9, stock: 30}], 9),
    book(ex, omen, [{pay: 4300, receive: 1, stock: 3}], 6),
  ];
}
