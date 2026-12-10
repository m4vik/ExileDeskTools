import {useEffect, useId, useMemo, useState} from 'react';
import {
  freshShortBook, scanShortArbitrage, SHORT_CURRENCIES, type GoldFees, type ShortBook, type ShortCurrency,
} from './shortArbitrage.ts';
import './shortArbitrage.css';

const format = (n: number) => n.toLocaleString(undefined, {maximumFractionDigits: 3});
const signed = (n: number) => (n > 0 ? '+' : '') + format(n);
const emptyFees: GoldFees['fees'] = {};
const age = (time: number, now: number) => Math.max(0, Math.floor((now - time) / 1000)) + 's';

export function ShortArbitrageView({books, league, fees, compact = false}: {
  books: readonly ShortBook[]; league: string; fees?: GoldFees; compact?: boolean;
}) {
  const [start, setStart] = useState<ShortCurrency>('Exalted Orb');
  const [item, setItem] = useState('');
  const [units, setUnits] = useState('100');
  const [gold, setGold] = useState('10000');
  const [goldValue, setGoldValue] = useState('');
  const [now, setNow] = useState(Date.now);
  const itemList = useId();
  useEffect(() => {
    const timer = window.setInterval(() => {if (!document.hidden) setNow(Date.now());}, 3000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => setNow(Date.now()), [books]);
  const local = books.filter(book => book.league === league);
  const items = [...new Set(local.flatMap(book => [book.from, book.to]))]
    .filter(name => !(SHORT_CURRENCIES as readonly string[]).includes(name)).sort();
  const selected = items.find(name => name.toLowerCase() === item.trim().toLowerCase()) ?? item.trim();
  const visible = local.filter(book => !selected || book.from === selected || book.to === selected ||
    (SHORT_CURRENCIES as readonly string[]).includes(book.from) && (SHORT_CURRENCIES as readonly string[]).includes(book.to));
  const recent = visible.filter(book => freshShortBook(book, now));
  const fresh = recent.filter(book => book.levels.length > 0);
  const budgetReady = units !== '' && gold !== '' && Number.isSafeInteger(Number(units)) && Number(units) > 0 &&
    Number.isSafeInteger(Number(gold)) && Number(gold) >= 0;
  const plans = useMemo(() => budgetReady ? scanShortArbitrage(books, league, start, selected,
    {units: Number(units), gold: Number(gold), goldPerUnit: Number(goldValue)}, fees?.fees ?? emptyFees, now) : [],
  [books, league, start, selected, units, gold, goldValue, fees, now, budgetReady]);
  const missing = selected ? SHORT_CURRENCIES.flatMap(currency => currency === start
    ? [[start, selected], [selected, start]]
    : [[currency, start], [start, currency], [currency, selected], [selected, currency]])
    .filter(([from, to]) => from !== to && !fresh.some(book => book.from === from && book.to === to)) : [];
  const count = compact ? 4 : 12;

  return <section className={'short-exchange' + (compact ? ' short-exchange-compact' : '')} aria-label="Short Arbitrage">
    <p className="short-status" aria-live="polite">
      {league || 'No league selected'} · {fresh.length} recent {fresh.length === 1 ? 'direction' : 'directions'}
      {visible.length > recent.length && ` · ${visible.length - recent.length} expired`}
    </p>
    <div className="short-fields">
      <label>Start currency<select value={start} onChange={event => {
        setStart(event.target.value as ShortCurrency);
        setGoldValue('');
      }}>{SHORT_CURRENCIES.map(name => <option key={name}>{name}</option>)}</select></label>
      <label>Item<input list={itemList} value={item} placeholder="All scanned items" onChange={event => setItem(event.target.value)}/>
        <datalist id={itemList}>{items.map(name => <option value={name} key={name}/>)}</datalist></label>
      <label>Capital<input type="number" min="1" step="1" value={units} onChange={event => setUnits(event.target.value)}/></label>
      <label>Gold budget<input type="number" min="0" step="1" value={gold} onChange={event => setGold(event.target.value)}/></label>
      <label>Gold per {start.replace(' Orb', '')}<input type="number" min="0" step="any" value={goldValue} placeholder="Optional" onChange={event => setGoldValue(event.target.value)}/></label>
    </div>
    {!local.length && <p>Open Vaal Street in game. Hold Alt over Market Ratio with Auto capture on, or press Alt+R. Swap the exchange boxes to capture the reverse.</p>}
    {local.length > 0 && !fresh.length && <p>Read a pair with available stock in game. Captures expire after three minutes.</p>}
    {fresh.length > 0 && budgetReady && !plans.length && <p>No complete route fills within these budgets. Scan the missing directions or check for a larger offer.</p>}
    {!budgetReady && <p>Enter a whole starting amount and gold budget.</p>}
    {plans.length > 0 && <div className="short-routes">
      <p>Each step uses one observed price level. Profit excludes leftover items and intermediate currency.</p>
      {plans.slice(0, count).map(result => {
        const {plan} = result;
        const display = result.net ?? plan.profit;
        return <details key={JSON.stringify(result.assets)}>
          <summary><b>{result.assets.join(' → ')}</b>
            <span className={display > 0 ? 'short-gain' : 'short-loss'}>{signed(display)} {result.net === null ? 'before gold' : 'net'}</span>
          </summary>
          <p>{format(plan.spent)} committed · {format(plan.returned)} returned · {result.goldKnown
            ? `est. ${format(plan.gold)} gold` : 'fee incomplete · gold budget unverified'}
            {result.net !== null && ` · ${format(plan.roi)}% ROI`}</p>
          <ol>{plan.steps.map((step, index) => <li key={step.from}>
            Give <b>{format(step.paid)} {step.from}</b> → get <b>{format(step.received)} {step.to}</b>
            <small>{format(result.quotes[index].stock)} in stock at {format(result.quotes[index].pay)} : {format(result.quotes[index].receive)}
              {' · read ' + age(result.ages[index], now) + ' ago'}
              {result.goldKnown && ` · est. ${format(step.gold)} gold`}
              {step.remaining > 0 && ` · ${format(step.remaining)} ${step.from} ${index ? 'left over' : 'held back'}`}</small>
          </li>)}</ol>
        </details>;
      })}
    </div>}
    {missing.length > 0 && <details className="short-book-list">
      <summary>Directions to scan ({missing.length})</summary>
      <ul>{missing.map(([from, to]) => <li key={JSON.stringify([from, to])}>{from} → {to}</li>)}</ul>
    </details>}
    {visible.length > 0 && <details className="short-book-list">
      <summary>Game captures ({visible.length})</summary>
      <ul>{visible.map(book => <li key={JSON.stringify([book.from, book.to])}>
        {book.from} → {book.to} <small>{age(book.at, now)} ago{freshShortBook(book, now)
          ? (book.levels.length ? '' : ' · no exact lot')
          : ' · expired'}</small>
      </li>)}</ul>
    </details>}
  </section>;
}
