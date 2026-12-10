import {Fragment, useEffect, useMemo, useState, type ReactNode} from 'react';
import {
  freshShortBook, scanShortRoutes, shortDirections, shortValues, SHORT_CURRENCIES,
  type GoldFees, type ShortBook, type ShortCurrency, type ShortHoldings, type ShortRoute,
} from './shortArbitrage.ts';
import './shortArbitrage.css';

// Short Arbitrage: loops through the Currency Exchange from what the player read in game seconds ago.
// The layout follows ExileDesk Trade's Arbitrage (rail with capital and filters, a table of the best
// loops, a row opens its steps), so Trade's own styles apply there and shortArbitrage.css styles the
// same class names inside Exile Desk.

const SETTINGS_KEY = 'exile-short-arbitrage-v2';
const SHORT_NAME: Record<ShortCurrency, string> = {'Exalted Orb': 'Ex', 'Chaos Orb': 'C', 'Divine Orb': 'Div'};
type Settings = {holdings: Record<ShortCurrency, string>; gold: string; goldPerEx: string; start: ShortCurrency | ''; item: string; legs: 3 | 4};
const DEFAULTS: Settings = {
  holdings: {'Exalted Orb': '1000', 'Chaos Orb': '0', 'Divine Orb': '5'}, gold: '200000', goldPerEx: '', start: '', item: '', legs: 4,
};
type Sort = 'value' | 'roi' | 'gold' | 'perGold';

function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (saved && typeof saved === 'object') return {...DEFAULTS, ...saved, holdings: {...DEFAULTS.holdings, ...saved.holdings}};
  } catch { /* storage unavailable */ }
  return DEFAULTS;
}

const format = (n: number, digits = 2) => n.toLocaleString(undefined, {maximumFractionDigits: Math.abs(n) >= 100 ? 0 : digits});
const signed = (n: number, digits = 2) => (n > 0 ? '+' : '') + format(n, digits);
const age = (time: number, now: number) => {
  const s = Math.max(0, Math.floor((now - time) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};
const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : NaN);
const short = (name: string) => SHORT_NAME[name as ShortCurrency] ?? name;
/** A rate as a player says it: ×150 for one in, ÷13 when 13 go in for one out. */
const hop = (pay: number, receive: number) => receive >= pay ? '×' + format(receive / pay, 2) : '÷' + format(pay / receive, 2);
const isCurrency = (name: string) => (SHORT_CURRENCIES as readonly string[]).includes(name);

export type ShortIcon = (name: string, size: number) => ReactNode;

export function ShortArbitrageView({books, league, fees, compact = false, variant = 'desk', icon}: {
  books: readonly ShortBook[]; league: string; fees?: GoldFees; compact?: boolean; variant?: 'desk' | 'trade'; icon?: ShortIcon;
}) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [now, setNow] = useState(Date.now);
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('value');
  const [losing, setLosing] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => {if (!document.hidden) setNow(Date.now());}, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => setNow(Date.now()), [books]);
  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage unavailable */ }
  }, [settings]);
  const set = (patch: Partial<Settings>) => setSettings(current => ({...current, ...patch}));
  const mark = (name: string, size = 16) => icon ? <span className="short-icon" title={name}>{icon(name, size)}</span> : <b>{short(name)}</b>;
  // Exalted, Chaos and Divine look alike as small icons: the rate list names them.
  const label = (name: string, size = 14) => isCurrency(name) ? <b className="short-cur" title={name}>{short(name)}</b> : mark(name, size);
  const amount = (n: number, name: string, size = 16) => <span className="short-amount"><b>{format(n)}</b> {label(name, size)}</span>;

  const local = useMemo(() => books.filter(book => book.league === league), [books, league]);
  const items = useMemo(() => [...new Set(local.flatMap(book => [book.from, book.to]))].filter(name => !isCurrency(name)).sort(), [local]);
  const item = items.includes(settings.item) ? settings.item : '';
  const holdings = Object.fromEntries(SHORT_CURRENCIES.map(name => [name, whole(settings.holdings[name])])) as ShortHoldings;
  const gold = whole(settings.gold);
  const goldPerEx = Number(settings.goldPerEx.replace(',', '.'));
  const budgetReady = Number.isSafeInteger(gold) && SHORT_CURRENCIES.every(name => Number.isSafeInteger(holdings[name])) &&
    SHORT_CURRENCIES.some(name => holdings[name] > 0);
  const routes = useMemo(() => budgetReady ? scanShortRoutes(books, league, {
    start: settings.start, item, holdings, gold, goldPerExalted: goldPerEx > 0 ? goldPerEx : null, maxLegs: settings.legs,
  }, fees?.fees ?? {}, now) : [],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [books, league, settings, item, fees, now, budgetReady]);
  const values = useMemo(() => shortValues(books, league, now), [books, league, now]);
  const directions = shortDirections(books, league, item, now);
  const fresh = local.filter(book => book.levels.length && freshShortBook(book, now));
  const winners = routes.filter(route => route.gain > 0);
  const sorted = [...(losing ? routes : winners)].sort((a, b) => {
    if (sort === 'roi') return b.plan.roi - a.plan.roi;
    if (sort === 'gold') return a.plan.gold - b.plan.gold;
    if (sort === 'perGold') return (b.perThousandGold ?? -Infinity) - (a.perThousandGold ?? -Infinity);
    return 0;   // the engine's order: value in Exalted
  });
  const shown = sorted.slice(0, compact ? 3 : 25);
  const nearest = !winners.length ? routes.slice(0, compact ? 1 : 3) : [];
  // One read covers a pair both ways (Available and Competing Trades), so the to-do counts pairs.
  const missingPairs = (list: typeof directions) => new Set(list.filter(direction => !direction.fresh)
    .map(direction => [direction.from, direction.to].sort().join(' + '))).size;
  const missingBase = missingPairs(directions.slice(0, 6));
  const missingItem = item ? missingPairs(directions.slice(6)) : 0;
  const oldest = (route: ShortRoute) => Math.min(...route.ages);
  const header = (key: Sort, label: string, title: string) => <th className={'num sortable' + (sort === key ? ' sorted' : '')} title={title}
    onClick={() => setSort(key)}>{label}{sort === key ? ' ▾' : ''}</th>;

  const scanList = <div className={'short-scan' + (compact ? ' short-scan-compact' : '')} aria-label="Exchange rates read in game">
    {directions.map(({from, to, book, fresh: ok}, index) => {
      const level = book?.levels[0];
      const state = ok ? 'ok' : book ? 'old' : 'missing';
      const title = book ? `${from} → ${to}: read ${age(book.at, now)} ago${level ? ` · pay ${level.pay}, get ${level.receive} · stock ${level.stock}` : ' · no exact lot'}${ok ? '' : ' · scan again'}`
        : `${from} → ${to}: not read yet. Put ${from} and ${to} in the exchange (either way round) and hold Alt over Market Ratio: one read gives both directions.`;
      return <Fragment key={from + '>' + to}>
        {index === 6 && <span className="short-scan-split" aria-hidden="true"/>}
        <span className={'short-dir short-dir-' + state} title={title}>
          <i aria-hidden="true"/>{label(from)}<span aria-hidden="true">→</span>{label(to)}
          {!compact && <small>{level ? `${format(level.pay, 3)} : ${format(level.receive, 3)}` : book ? 'no lot' : '—'}</small>}
          {!compact && <small className="short-dir-age">{book ? age(book.at, now) : ''}</small>}
        </span>
      </Fragment>;
    })}
  </div>;

  const holdingsFields = <div className="short-holdings">
    {SHORT_CURRENCIES.map(name => <label key={name} className="short-hold" title={`${name} you can put into a loop`}>
      {label(name, 18)}
      <input inputMode="numeric" aria-label={`${name} to use`} value={settings.holdings[name]}
        onChange={event => set({holdings: {...settings.holdings, [name]: event.target.value.replace(/\D/g, '')}})}/>
    </label>)}
    <label className="short-hold" title="Gold you are willing to spend on fees">
      <span className="short-gold-mark">Gold</span>
      <input inputMode="numeric" aria-label="Gold budget" value={settings.gold} onChange={event => set({gold: event.target.value.replace(/\D/g, '')})}/>
    </label>
  </div>;

  const startPicker = <div className="short-seg" role="group" aria-label="Start from">
    <button type="button" className={'btn small' + (settings.start === '' ? ' primary' : '')} aria-pressed={settings.start === ''}
      onClick={() => set({start: ''})}>Any</button>
    {SHORT_CURRENCIES.map(name => <button key={name} type="button" className={'btn small' + (settings.start === name ? ' primary' : '')}
      aria-pressed={settings.start === name} onClick={() => set({start: name})} title={`Start and end in ${name}`}>{label(name, 16)}</button>)}
  </div>;

  const itemPicker = <div className="short-items" role="group" aria-label="Item">
    <button type="button" className={'btn small' + (item === '' ? ' primary' : '')} aria-pressed={item === ''} onClick={() => set({item: ''})}>All</button>
    {items.map(name => <button key={name} type="button" className={'btn small' + (item === name ? ' primary' : '')} aria-pressed={item === name}
      onClick={() => set({item: name})} title={name}>{mark(name, 16)}{!icon || !compact || item === name ? <span className="short-item-name">{name}</span> : null}</button>)}
    {!items.length && <span className="muted">Read an item against Exalted, Chaos or Divine.</span>}
  </div>;

  const routeRow = (route: ShortRoute) => {
    const key = route.assets.join('>');
    const expanded = open === key;
    const gain = route.gain;
    return <Fragment key={key}>
      <tr className="route" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : key)}>
        <td className="loop-cell"><span className="loop">
          {route.assets.map((name, index) => <span key={index} className="short-hop-pair">
            {index > 0 && <span className="hop" title={`Pay ${route.quotes[index - 1].pay}, get ${route.quotes[index - 1].receive}`}>
              <i className="k live"/>{hop(route.quotes[index - 1].pay, route.quotes[index - 1].receive)}</span>}
            <span className="node">{label(name, 18)}</span>
          </span>)}
        </span></td>
        <td className="num">{amount(route.plan.spent, route.start, 15)}</td>
        <td className="num"><span className={gain > 0 ? 'gain' : gain < 0 ? 'loss' : 'muted'}>{gain === 0 ? '±0' : signed(gain)} {label(route.start)}</span>
          {!compact && <span className="muted short-pct">{signed(route.plan.roi, 1)}%</span>}
          {route.net === null && <small className="muted short-note short-block" title={route.goldKnown ? 'Set the gold value to subtract gold' : 'A gold fee is unknown'}> before gold</small>}
        </td>
        {!compact && <td className="num">{route.gainEx === null ? <span className="muted">–</span> : <>{signed(route.gainEx)} {label('Exalted Orb')}</>}</td>}
        <td className="num">{route.goldKnown ? format(route.plan.gold) : <span className="muted" title="A gold fee is unknown">?</span>}</td>
        {!compact && <td className="num">{route.perThousandGold === null ? <span className="muted">–</span> : format(route.perThousandGold)}</td>}
        {!compact && <td className={'num' + (now - oldest(route) > 90_000 ? ' muted' : '')}>{age(oldest(route), now)}</td>}
      </tr>
      {expanded && <tr className="short-detail-row"><td colSpan={compact ? 4 : 7} style={{padding: 0}}>
        <div className="detail">
          <div className="row hint">
            <span>Uses <b>{format(route.plan.spent)}</b> {label(route.start)} · ends with <b>{format(route.plan.returned)}</b>{' '}
              {route.goldKnown ? `· about ${format(route.plan.gold)} gold` : '· gold fee unknown'}</span>
          </div>
          <table>
            <thead><tr><th>Step · in game</th><th className="num" title="What one lot pays and gets">Lot</th>
              {!compact && <th className="num">Stock</th>}<th className="num">Gold</th>{!compact && <th className="num">Read</th>}</tr></thead>
            <tbody>{route.plan.steps.map((step, index) => {
              const level = route.quotes[index];
              return <tr key={index}>
                <td>{index + 1} · I have {amount(step.paid, step.from, 15)} → I want {amount(step.received, step.to, 15)}
                  {step.remaining > 0 && <small className="muted"> · {format(step.remaining)} {short(step.from)} {index ? 'left over' : 'kept'}</small>}</td>
                <td className="num">{level.pay} : {level.receive}</td>
                {!compact && <td className="num">{format(level.stock)}</td>}
                <td className="num">{route.goldKnown ? format(step.gold) : '?'}</td>
                {!compact && <td className="num">{age(route.ages[index], now)}</td>}
              </tr>;
            })}</tbody>
          </table>
        </div>
      </td></tr>}
    </Fragment>;
  };

  // In-game panel: one card per loop. The chain reads left to right, the profit is the headline, and the
  // steps open underneath in the order they are placed, with what goes in I have and I want.
  const freshness = (route: ShortRoute) => {
    const read = now - oldest(route);
    const left = Math.max(0, 180_000 - read);
    const state = read > 90_000 ? 'old' : 'ok';
    return <span className={'short-age short-age-' + state} title="The oldest rate in this loop. Rates expire three minutes after they are read.">
      <i aria-hidden="true"/>read {age(oldest(route), now)} ago · {left > 0 ? `expires in ${age(now - left, now)}` : 'expired'}
    </span>;
  };
  const routeCard = (route: ShortRoute) => {
    const key = route.assets.join('>');
    const expanded = open === key;
    const gain = route.gain;
    const tone = gain > 0 ? 'gain' : gain < 0 ? 'loss' : 'muted';
    return <li key={key} className={'short-card' + (expanded ? ' short-card-open' : '')}>
      <button type="button" className="short-card-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : key)}
        title={expanded ? 'Hide the steps' : 'Show what to put in I have and I want for each step'}>
        <span className="short-chain">
          {route.assets.map((name, index) => <Fragment key={index}>
            {index > 0 && <span className="short-link" title={`Pay ${route.quotes[index - 1].pay}, get ${route.quotes[index - 1].receive}`}>
              <small>{hop(route.quotes[index - 1].pay, route.quotes[index - 1].receive)}</small><span aria-hidden="true">→</span></span>}
            <span className="short-node">{label(name, 18)}</span>
          </Fragment>)}
        </span>
        <span className="short-card-profit">
          <b className={tone}>{gain === 0 ? '±0' : signed(gain)} {label(route.start)}</b>
          <small className={tone}>{signed(route.plan.roi, 1)}%{route.gainEx !== null && route.start !== 'Exalted Orb' ? ` · ${signed(route.gainEx, 0)} Ex` : ''}</small>
        </span>
        <span className="short-card-meta">
          <span>Needs {amount(route.plan.spent, route.start, 14)}</span>
          <span>{route.goldKnown ? `${format(route.plan.gold)} gold` : <span title="A gold fee is unknown">gold ?</span>}</span>
          {route.net === null && <span className="muted" title={route.goldKnown ? 'Set the gold value to subtract gold' : 'A gold fee is unknown'}>before gold</span>}
          {freshness(route)}
          <span className="short-card-caret" aria-hidden="true">{expanded ? '▴' : '▾'}</span>
        </span>
      </button>
      {expanded && <ol className="short-steps">
        {route.plan.steps.map((step, index) => {
          const level = route.quotes[index];
          return <li key={index}>
            <span className="short-step-num">{index + 1}</span>
            <span className="short-step-what">
              <span><small>I have</small> {amount(step.paid, step.from, 15)}</span>
              <span aria-hidden="true" className="muted">→</span>
              <span><small>I want</small> {amount(step.received, step.to, 15)}</span>
              {step.remaining > 0 && <small className="muted short-step-left">{format(step.remaining)} {short(step.from)} {index ? 'left over' : 'kept'}</small>}
            </span>
            <span className="short-step-lot" title="What one lot pays and gets · gold for this order">
              {level.pay} : {level.receive}<small>{route.goldKnown ? `${format(step.gold)} g` : '? g'}</small>
            </span>
          </li>;
        })}
        <li className="short-steps-end muted">Ends with <b>{format(route.plan.returned)}</b> {label(route.start)} from {format(route.plan.spent)}. Check each ratio in game before placing.</li>
      </ol>}
    </li>;
  };
  const cards = (list: ShortRoute[]) => <ul className="short-cards">{list.map(routeCard)}</ul>;

  const table = (list: ShortRoute[]) => <table className="short-table">
    <thead><tr>
      <th>Loop</th>
      <th className="num">Needs</th>
      {header('roi', 'Profit', 'Profit in the start currency; sort by return')}
      {!compact && header('value', 'In Ex', 'Profit valued in Exalted from the rates you read')}
      {header('gold', 'Gold', 'Gold fees for every order')}
      {!compact && header('perGold', 'Ex / 1k gold', 'Profit per 1000 gold spent: skips loops that burn gold for dust')}
      {!compact && <th className="num" title="The oldest rate in the loop">Read</th>}
    </tr></thead>
    <tbody>{list.map(routeRow)}</tbody>
  </table>;

  const status = !league ? 'Choose a league first.'
    : !local.length ? 'Nothing read yet. Open the exchange in game, turn on Auto capture and hold Alt over Market Ratio once for each pair below. One read gives both directions.'
      : !fresh.length ? 'Every rate is older than three minutes. Read the pairs again.'
        : !budgetReady ? 'Enter whole amounts of the currency you hold and a gold budget.'
          : null;

  const results = <>
    {status && <p className="notice">{status}</p>}
    {!status && (missingBase > 0 || missingItem > 0) && <p className="hint short-todo">
      {missingBase > 0 && <>Read {missingBase} more currency {missingBase === 1 ? 'pair' : 'pairs'} for conversions. </>}
      {missingItem > 0 && <>Read {item} against {missingItem} more {missingItem === 1 ? 'currency' : 'currencies'}. </>}
      One read covers both directions; hover a grey pair to see what to set in the exchange.
    </p>}
    {!status && <div className="loops-head"><span>{winners.length ? `${winners.length} profitable ${winners.length === 1 ? 'loop' : 'loops'}` : 'No profitable loop right now'}</span>
      <span className="muted">{fresh.length} fresh {fresh.length === 1 ? 'rate' : 'rates'}{values['Divine Orb'] ? ` · 1 Div ≈ ${format(values['Divine Orb'], 0)} Ex` : ''}</span></div>}
    {shown.length > 0 && (compact ? cards(shown) : table(shown))}
    {compact && sorted.length > shown.length && <p className="hint short-more">+{sorted.length - shown.length} more {losing ? '' : 'profitable '}{sorted.length - shown.length === 1 ? 'loop' : 'loops'} on the Vaal Street page.</p>}
    {!status && !winners.length && nearest.length > 0 && <>
      <p className="hint">Closest {nearest.length === 1 ? 'loop, losing' : 'loops, all losing'} at these rates:</p>
      {compact ? cards(nearest) : table(nearest)}
    </>}
    {!status && routes.length > winners.length && winners.length > 0 && !compact && <label className="short-check">
      <input type="checkbox" checked={losing} onChange={event => setLosing(event.target.checked)}/> Show losing loops too</label>}
    {!compact && <p className="hint short-foot">Each order fills at one read ratio in whole lots; leftovers stay in your inventory and are not counted. Rates expire three minutes after they are read. Check every ratio again before you place the order.</p>}
  </>;

  if (compact) {
    return <section className={`short-exchange short-${variant} short-exchange-compact`} aria-label="Short Arbitrage">
      {scanList}
      <div className="short-controls">
        <span className="short-cap">Use</span>{holdingsFields}
        <span className="short-cap">Start</span>
        <div className="short-line">{startPicker}<button type="button" className={'btn small' + (settings.legs === 4 ? ' primary' : '')}
          aria-pressed={settings.legs === 4} onClick={() => set({legs: settings.legs === 4 ? 3 : 4})}
          title="Allow a fourth order, e.g. buy Divine with Exalted before buying the item">Up to 4 orders</button></div>
        <span className="short-cap">Item</span>{itemPicker}
      </div>
      {results}
    </section>;
  }

  return <section className={`short-exchange short-${variant} workspace`} aria-label="Short Arbitrage">
    <div className="rail">
      <div className="capcard">
        <h2>What you can use</h2>
        {holdingsFields}
        <div className="field short-gold-value">
          <label htmlFor="short-gold-value">Gold per Exalted <span className="muted">(optional)</span></label>
          <input id="short-gold-value" inputMode="decimal" placeholder="e.g. 300" value={settings.goldPerEx}
            onChange={event => set({goldPerEx: event.target.value.replace(/[^\d.,]/g, '')})}
            title="What gold is worth to you. With a value, profit is counted after gold."/>
        </div>
      </div>
      <h2>Start from</h2>
      {startPicker}
      <h2>Item</h2>
      {itemPicker}
      <h2>Route length</h2>
      <div className="short-seg" role="group" aria-label="Route length">
        {([3, 4] as const).map(legs => <button key={legs} type="button" className={'btn small' + (settings.legs === legs ? ' primary' : '')}
          aria-pressed={settings.legs === legs} onClick={() => set({legs})}>{legs === 3 ? 'Up to 3 orders' : 'Up to 4 orders'}</button>)}
      </div>
      <h2>Rates read in game</h2>
      {scanList}
      <p className="hint">Green: fresh · amber: older than 3 min · grey: not read. One Alt read of a pair fills both of its directions: Available Trades one way, Competing Trades the other. Three reads cover the currencies, three more the chosen item.</p>
    </div>
    <div className="main">{results}</div>
  </section>;
}
