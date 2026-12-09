import test from 'node:test';
import assert from 'node:assert/strict';
import {planExchange, plannerFeed, triangleSignal, type Quote} from '../shared/exchangePlanner.ts';
import type {TradeSeries} from '../shared/tradeFeed.ts';

const exChaos: Quote = {from: 'exalted', to: 'chaos', pay: 10, receive: 1, lots: 20, gold: 3};
const chaosEx: Quote = {from: 'chaos', to: 'exalted', pay: 1, receive: 14, lots: 10, gold: 2};
const cap = {units: 130, gold: 1000, goldPerUnit: 10};

test('a maker spread uses both directional prices, sizes to depth and values gold in starting units', () => {
  const [route] = planExchange('exalted', [exChaos, chaosEx], cap);
  assert.deepEqual([route.spent, route.returned, route.profit, route.gold, route.net, route.perThousand], [100, 140, 40, 50, 35, 800]);
  assert.ok(Math.abs(route.roi - 35 / 105 * 100) < 1e-10);
  assert.equal(route.steps[0].remaining, 30);
  const [smaller] = planExchange('exalted', [exChaos, chaosEx], {...cap, gold: 14});
  assert.deepEqual([smaller.spent, smaller.gold, smaller.returned], [20, 10, 28]);
  assert.equal(planExchange('exalted', [exChaos], cap).length, 0);
});

test('three-leg loop rounds lots, keeps dust separate and ranks by net gain', () => {
  const triangle: Quote[] = [exChaos, {from: 'chaos', to: 'divine', pay: 3, receive: 2, lots: 4, gold: 5},
    {from: 'divine', to: 'exalted', pay: 3, receive: 65, lots: 2, gold: 11}];
  const [spread, loop] = planExchange('exalted', [...triangle, chaosEx], cap);
  assert.equal(spread.steps.length, 2);
  assert.deepEqual([loop.spent, loop.returned, loop.gold], [90, 130, 64]);
  assert.equal(loop.steps[0].remaining, 40);
  assert.equal(loop.perThousand, 625);

  const [limited] = planExchange('exalted', [{...exChaos, receive: 20}, {...chaosEx, lots: 2}], cap);
  assert.deepEqual([limited.spent, limited.returned, limited.steps[1].remaining], [10, 28, 18]);
});

test('unknown or illegal quotes and budgets that cannot fill one lot produce no result', () => {
  for (const q of [{...exChaos, gold: NaN}, {...exChaos, lots: 1.5}, {...exChaos, pay: 0}]) {
    assert.equal(planExchange('exalted', [q, chaosEx], cap).length, 0);
  }
  for (const c of [{...cap, units: 9}, {...cap, gold: 4}, {...cap, goldPerUnit: NaN}, {...cap, units: Infinity}]) {
    assert.equal(planExchange('exalted', [exChaos, chaosEx], c).length, 0);
  }
  const [free] = planExchange('exalted', [{...exChaos, gold: 0}, {...chaosEx, gold: 0}], {...cap, gold: 0});
  assert.equal(free.perThousand, null);
  const [loss] = planExchange('exalted', [exChaos, {...chaosEx, receive: 7}], cap);
  assert.ok(loss.net < 0);
});

const data = (quote: string, rows: [string, number, number, number][]): TradeSeries => ({league: 'Standard', quote, latest: 7200,
  series: rows.map(([item, hour, units, amount]) => ({item: 'Currency/' + item, points: [{hour, units, amount}]}))});
const exalted = data('exalted', [['CurrencyModValues', 7200, 1, 200], ['CurrencyRerollRare', 7200, 10, 100]]);
const chaos = data('chaos', [['CurrencyModValues', 7200, 2, 44]]);

test('archive signal uses actual independent direct rates and volume from one hour and league', () => {
  const {rates} = plannerFeed(exalted, chaos);
  assert.equal(rates.length, 6);
  assert.deepEqual(rates.find(r => r.from === 'exalted' && r.to === 'divine'), {from: 'exalted', to: 'divine', hour: 7200, rate: .005, units: 200});
  const signal = triangleSignal(rates, 'exalted')!;
  assert.deepEqual(signal.cycle, ['exalted','divine','chaos','exalted']);
  assert.ok(Math.abs(signal.gap - 10) < 1e-10);
  assert.equal(triangleSignal(plannerFeed(exalted, {...chaos, series: []}).rates, 'exalted'), null);
  const old = data('chaos', [['CurrencyModValues', 3600, 2, 44]]);
  assert.equal(triangleSignal(plannerFeed(exalted, old).rates, 'exalted'), null);
  assert.throws(() => plannerFeed(exalted, {...chaos, league: 'Hardcore'}));
});
