import test from 'node:test';
import assert from 'node:assert/strict';
import {readShortBooks, saveShortBook, scanShortArbitrage, shortBook, SHORT_BOOK_AGE_MS} from '../shared/shortArbitrage.ts';
import type {BookRow} from '../shared/vaalStreet.ts';

const now = 1_000_000;
const league = 'Standard';
const ex = 'Exalted Orb', div = 'Divine Orb', chaos = 'Chaos Orb', essence = 'Greater Essence of Haste';
const row = (want: number, have: number, stock: number | null, worse = false): BookRow => ({want, have, stock, worse, text: ''});
const cap = {units: 104, gold: 70, goldPerUnit: 10};
const book = (from: string, to: string, want: number, have: number, stock: number) =>
  shortBook(league, from, to, [row(want, have, stock)], now)!;
const fees = {[essence]: 5, [div]: 4, [ex]: 1, [chaos]: 2};

test('capture retains directed Stock at exact whole ratios and rejects summed depths', () => {
  const capture = shortBook(league, ex, essence, [row(1, 2.5, 23), row(2, 6, 8), row(1, 7, 90, true), row(1, 4, null)], now);
  assert.deepEqual(capture?.levels, [{pay: 5, receive: 2, stock: 23}, {pay: 3, receive: 1, stock: 8}]);
  assert.equal(shortBook(league, ex, essence, [row(1, 4, null)], now), null);
  assert.deepEqual(shortBook(league, ex, essence, [row(2, 5, 1)], now)?.levels, []);
});

test('ranks item triangle and direct flip, sizes whole lots, and reports gains after fees', () => {
  const books = [book(ex, essence, 2, 10, 30), book(essence, div, 1, 5, 3),
    book(div, ex, 33, 1, 99), book(essence, ex, 7, 1, 35)];
  const [direct, triangle] = scanShortArbitrage(books, league, ex, essence, cap, fees, now);
  assert.deepEqual(direct.assets, [ex, essence, ex]);
  assert.equal(direct.net, 4);
  assert.deepEqual(triangle.assets, [ex, essence, div, ex]);
  assert.deepEqual(triangle.plan.steps.map(step => [step.paid, step.received, step.remaining]), [[25, 5, 79], [5, 1, 0], [1, 33, 0]]);
  assert.equal(triangle.plan.gold, 62);
  assert.ok(Math.abs(triangle.net! - 1.8) < 1e-10);
  const [better] = scanShortArbitrage(books, league, ex, essence, {...cap, gold: 300}, fees, now);
  assert.deepEqual(better.assets, [ex, essence, div, ex]);
  assert.ok(better.net! > direct.net!);
});

test('can convert first to buy the item in Divine, and never invents an unobserved reverse quote', () => {
  const books = [book(ex, div, 1, 35, 4), book(div, essence, 10, 1, 30), book(essence, ex, 7, 1, 80)];
  const [plan] = scanShortArbitrage(books, league, ex, essence, {...cap, units:69, gold: 500}, fees, now);
  assert.deepEqual(plan.assets, [ex, div, essence, ex]);
  assert.equal(plan.plan.spent, 35);
  assert.equal(plan.plan.returned, 70);
  assert.equal(scanShortArbitrage(books, league, div, '', cap, fees, now).some(result => result.assets.join() === [div, ex, essence, div].join()), false);
  assert.equal(scanShortArbitrage(books.slice(0, 2), league, ex, essence, cap, fees, now).length, 0);
});

test('stale and cross-league legs cannot complete a cycle; empty observations replace old stock', () => {
  const books = [book(ex, essence, 2, 10, 30), book(essence, div, 1, 5, 3), book(div, ex, 33, 1, 99)];
  const old = {...books[2], at: now - SHORT_BOOK_AGE_MS - 1};
  assert.equal(scanShortArbitrage([...books.slice(0, 2), old], league, ex, '', cap, fees, now).length, 0);
  assert.equal(scanShortArbitrage([...books.slice(0, 2), {...books[2], league: 'Hardcore'}], league, ex, '', cap, fees, now).length, 0);
  const next = saveShortBook(books, {...books[0], levels: [], at: now + 1});
  assert.equal(readShortBooks(next).length, 3);
  assert.equal(scanShortArbitrage(next, league, ex, '', cap, fees, now + 1).length, 0);
  assert.deepEqual(saveShortBook(next, books[0]), next);
});

test('incomplete fees do not produce a net estimate or bypass known fee costs', () => {
  const books = [book(ex, essence, 1, 5, 9), book(essence, ex, 10, 1, 15)];
  const [route] = scanShortArbitrage(books, league, ex, '', {...cap, gold: 12}, {[ex]: 1}, now);
  assert.equal(route.plan.returned, 10);
  assert.equal(route.goldKnown, false);
  assert.equal(route.net, null);
  assert.equal(scanShortArbitrage(books, league, ex, '', {...cap, gold: 9}, {[ex]: 1}, now).length, 0);
});

test('route board finds the Omen of Light loop from Divine, values it in Exalted and needs four legs from Exalted', async () => {
  const {scanShortRoutes, shortValues, shortDirections} = await import('../shared/shortArbitrage.ts');
  const omen = 'Omen of Light';
  // 1 Div = 400 Ex, 1 Chaos = 30 Ex. The omen costs 10 Div but sells for 150 Chaos (= 11.25 Div).
  const books = [book(div, ex, 400, 1, 20_000), book(ex, div, 1, 405, 50), book(chaos, ex, 30, 1, 27_000), book(ex, chaos, 1, 31, 900),
    book(chaos, div, 1, 13, 40), book(div, chaos, 13, 1, 500),
    book(div, omen, 1, 10, 5), book(omen, chaos, 150, 1, 1000)];
  const values = shortValues(books, league, now);
  assert.equal(values[ex], 1);
  assert.ok(Math.abs(values[div]! - Math.sqrt(400 * 405)) < 1e-9);
  const holdings = {[ex]: 0, [chaos]: 0, [div]: 20};
  const options = {start: '' as const, item: omen, holdings, gold: 100_000, goldPerExalted: null, maxLegs: 3 as const};
  const [route] = scanShortRoutes(books, league, options, fees, now);
  assert.deepEqual(route.assets, [div, omen, chaos, div]);
  assert.equal(route.start, div);
  // 20 Div → 2 omens → 300 Chaos → 23 Div (13 Chaos each), 1 Chaos left over.
  assert.deepEqual(route.plan.steps.map(step => [step.paid, step.received]), [[20, 2], [2, 300], [299, 23]]);
  assert.equal(route.gain, 3);
  assert.ok(route.gainEx! > 1000);
  // Holding only Exalted: three legs cannot reach the omen, four can.
  const exOnly = {...options, holdings: {[ex]: 9000, [chaos]: 0, [div]: 0}};
  assert.equal(scanShortRoutes(books, league, exOnly, fees, now).length, 0);
  const four = scanShortRoutes(books, league, {...exOnly, maxLegs: 4}, fees, now);
  assert.deepEqual(four[0].assets, [ex, div, omen, chaos, ex]);
  assert.ok(four[0].gain > 0);
  const directions = shortDirections(books, league, omen, now);
  assert.equal(directions.length, 12);
  assert.deepEqual(directions.filter(d => !d.fresh).map(d => [d.from, d.to]),
    [[ex, omen], [omen, ex], [chaos, omen], [omen, div]]);
});

test('one read of Chaos → Divine also gives Divine → Chaos from Competing Trades', async () => {
  const {shortBooksOfRead} = await import('../shared/shortArbitrage.ts');
  // I have Chaos, I want Divine. Available: sellers of Divine at 1 Div for 14 C (stock in Divine).
  // Competing: other buyers giving 13 C for 1 Div; their stock is the Chaos they offer.
  const [forward, reverse] = shortBooksOfRead(league, chaos, div, [row(1, 14, 40)], [row(1, 13, 900), row(1, 12, 5000)], now);
  assert.deepEqual([forward.from, forward.to, forward.levels], [chaos, div, [{pay: 14, receive: 1, stock: 40}]]);
  // Selling Divine into those buyers: pay 1 Div, receive 13 C, the best buyer first.
  assert.deepEqual([reverse.from, reverse.to, reverse.levels], [div, chaos,
    [{pay: 1, receive: 13, stock: 900}, {pay: 1, receive: 12, stock: 5000}]]);
  assert.equal(shortBooksOfRead(league, chaos, div, [row(1, 14, 40)], [], now).length, 1);
});
