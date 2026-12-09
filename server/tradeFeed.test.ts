import test from 'node:test';
import assert from 'node:assert/strict';
import {barFromTrade, barTradeIds, exchangeItemsFromTrade, leagueIds, type TradePrice, type TradeSeries} from '../shared/tradeFeed.ts';

const M = (id: string) => 'Metadata/Items/Currency/' + id;
const prices: TradePrice[] = [
  {id: 'exalted', name: 'Exalted Orb', metas: [M('CurrencyAddModToRare')], value_ex: 1},
  {id: 'divine', name: 'Divine Orb', metas: [M('CurrencyModValues')], value_ex: 300},
  {id: 'chaos', name: 'Chaos Orb', metas: [M('CurrencyRerollRare')], value_ex: 20},
  {id: 'regal', name: 'Regal Orb', metas: [M('CurrencyUpgradeMagicToRare')], value_ex: 0.5},
  {id: 'dead', name: 'Dead', metas: [M('Dead')], value_ex: 0},
];
const exSeries: TradeSeries = {league: 'Standard', quote: 'exalted', latest: 7200, series: [
  {item: M('CurrencyModValues'), points: [{hour: 3600, units: 2, amount: 580}, {hour: 7200, units: 1, amount: 300}]},
  {item: M('CurrencyRerollRare'), points: [{hour: 3600, units: 10, amount: 190}]},  // no trade in the latest hour
  {item: M('CurrencyUpgradeMagicToRare'), points: [{hour: 7200, units: 100, amount: 50}]},
]};

test('bar: targets valued by Trade, the trend from Trade moves, rates from Chaos and Divine', () => {
  const {items, rates, pinned} = barFromTrade(prices, {divine: 290 / 300, regal: 0.8}, [M('CurrencyUpgradeMagicToRare'), 'bad id!']);
  const by = Object.fromEntries(items.map(i => [i.id, i]));
  assert.equal(by.divine.priceEx, 300);
  assert.equal(by.divine.prevEx, 290);
  assert.equal(by.exalted.prevEx, 1);
  assert.equal(by.chaos.prevEx, null, 'no move from Trade: no arrow');
  assert.equal(by.annul, undefined, 'a currency Trade has no value for is left out');
  assert.deepEqual(rates, {chaos: 20, divine: 300, prevChaos: null, prevDivine: 290});
  assert.deepEqual(pinned.map(p => [p.label, p.priceEx, p.prevEx]), [['CurrencyUpgradeMagicToRare', 0.5, 0.4]]);
});

test('bar asks Trade for the trend of the targets and pins it knows', () => {
  assert.deepEqual(barTradeIds(prices, [M('CurrencyUpgradeMagicToRare'), M('Nope')]), ['divine', 'chaos', 'exalted', 'regal']);
});

test('exchange items: valued currencies without Exalted itself, busiest first', () => {
  const items = exchangeItemsFromTrade(prices, exSeries);
  assert.deepEqual(items.map(i => i.id), ['Currency/CurrencyModValues', 'Currency/CurrencyUpgradeMagicToRare', 'Currency/CurrencyRerollRare']);
  assert.deepEqual(items.map(i => i.volumeEx), [300, 50, 0]);
});

test('league ids from Trade', () => {
  assert.deepEqual(leagueIds([{id: 'Standard'}, {id: 'Hardcore'}, {id: 'Standard'}, {}]), ['Standard', 'Hardcore']);
  assert.deepEqual(leagueIds(null), []);
});
