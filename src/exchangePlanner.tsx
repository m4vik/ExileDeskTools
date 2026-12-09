import {useEffect, useMemo, useState} from 'react';
import {BAR_CURRENCIES, BAR_CURRENCY_LABEL, type BarCurrency} from '../shared/marketBar';
import {planExchange, plannerPairs, triangleSignal, type PlannerFeed, type Quote} from '../shared/exchangePlanner';
import {marketGet, marketProblem} from './vaalStreetData';
import './exchangePlanner.css';

type Draft = Record<'pay' | 'receive' | 'lots' | 'gold', string>;
const empty = (): Draft => ({pay: '', receive: '', lots: '', gold: ''});
const fields = [['pay', 'Give / lot'], ['receive', 'Get / lot'], ['lots', 'Available lots'], ['gold', 'Gold / lot']] as const;
const format = (n: number) => n.toLocaleString(undefined, {maximumFractionDigits: 4});
const hourLabel = (t: number) => new Date(t * 1000).toLocaleString();
const name = (id: BarCurrency) => BAR_CURRENCY_LABEL[id];
const parse = (s: string) => s.trim() === '' ? NaN : Number(s);

export default function ExchangePlanner({league}: {league: string}) {
  const [start, setStart] = useState<BarCurrency>('exalted');
  const [units, setUnits] = useState('100');
  const [gold, setGold] = useState('10000');
  const [value, setValue] = useState('');
  const [rows, setRows] = useState(() => plannerPairs.map(empty));
  const [feed, setFeed] = useState<PlannerFeed>();
  const [problem, setProblem] = useState('');
  const [load, setLoad] = useState(0);
  useEffect(() => {
    let active = true;
    setFeed(undefined);
    setProblem('');
    marketGet<PlannerFeed>('/v1/market/planner-rates', {league}).then(({body}) => {
      if (!active) return;
      if (league && league !== 'auto' && body.league !== league) {
        setProblem('The Trade feed is on another league. Switch its league to compare rates.');
      } else {
        setFeed(body);
      }
    }).catch(error => { if (active) setProblem(marketProblem(error, false)); });
    return () => {active = false;};
  }, [league, load]);

  function updateRow(index: number, field: keyof Draft, text: string) {
    setRows(prev => prev.map((row, i) => i === index ? {...row, [field]: text} : row));
  }
  const signal = feed && triangleSignal(feed.rates, start);
  const plans = useMemo(() => {
    const quotes: Quote[] = rows.map((r, i) => ({
      ...plannerPairs[i], pay: parse(r.pay), receive: parse(r.receive), lots: parse(r.lots), gold: parse(r.gold),
    }));
    return planExchange(start, quotes, {units: parse(units), gold: parse(gold), goldPerUnit: parse(value)});
  }, [rows, start, units, gold, value]);
  return <section className="exchange-planner">
    <header><div><h2>Exchange planner</h2><p>Compare a two-order flip with a three-currency loop in {league || 'your league'}.</p></div>
      <button type="button" onClick={() => setLoad(n => n + 1)}>Refresh archive</button></header>
    <div className="ep-budget">
      <label>Start currency<select value={start} onChange={e => {setStart(e.target.value as BarCurrency); setValue('');}}>
        {BAR_CURRENCIES.map(c => <option key={c} value={c}>{name(c)}</option>)}</select></label>
      <label>Capital ({name(start)})<input type="number" min="1" step="1" value={units} onChange={e => setUnits(e.target.value)}/></label>
      <label>Gold budget<input type="number" min="0" step="1" value={gold} onChange={e => setGold(e.target.value)}/></label>
      <label>Gold value of 1 {name(start)}<input type="number" min="0" step="any" value={value}
        placeholder="Your valuation" onChange={e => setValue(e.target.value)}/></label>
    </div>
    <h3>Directional orders</h3>
    <p>Copy the two sides separately from the in-game exchange. Enter a whole lot, how many lots you expect to fill, and its displayed gold fee. For a limit order, the fill is an assumption.</p>
    <p className="ep-notice" role="status">{problem || (feed ? feed.rates.length ? 'Archive column shows hourly executed averages. Available lots and gold come from your order inputs.' : 'No archived trades for these pairs in the past 24 hours.' : 'Loading archive…')}</p>
    {signal && <p>Archive cross-rate gap · {signal.cycle.map(name).join(' → ')} · {format(signal.gap)}% before gold and rounding · {hourLabel(signal.hour)}</p>}
    <div className="ep-scroll"><table><thead><tr><th>Exchange direction</th>{fields.map(([id, label]) => <th key={id}>{label}</th>)}<th>Archive · get per 1 given</th></tr></thead>
      <tbody>{plannerPairs.map(({from, to}, index) => {
        const rate = feed?.rates.find(r => r.from === from && r.to === to);
        const direction = name(from) + ' → ' + name(to);
        return <tr key={direction}><th scope="row">{direction}</th>
          {fields.map(([id, label]) => <td key={id}><input type="number" min={id === 'gold' ? 0 : 1} step="1" aria-label={direction + ' ' + label}
            value={rows[index][id]} onChange={e => updateRow(index, id, e.target.value)}/></td>)}
          <td>{rate ? <>{format(rate.rate)}<small>{hourLabel(rate.hour)} · {format(rate.units)} {name(from)} traded</small></> : '—'}</td>
        </tr>;
      })}</tbody></table></div>
    <h3>Estimated routes</h3>
    {!plans.length && <p role="status">Enter your gold valuation and at least one complete round trip. Each step needs enough currency, gold and available lots to fill a whole order.</p>}
    {plans.length > 0 && <p>Ranked by net {name(start)} at the largest fillable payout. Net deducts gold at your valuation. Leftover intermediate currency is shown separately.</p>}
    {plans.map(plan => {
      const path = [start, ...plan.steps.map(s => s.to)].map(name).join(' → ');
      return <details key={path} className="ep-route"><summary><strong>{path}</strong>
        <span className={plan.net > 0 ? 'ep-gain' : 'ep-loss'}>{format(plan.net)} {name(start)} net · {format(plan.roi)}% ROI</span></summary>
        <p>{format(plan.spent)} {name(start)} spent · {format(plan.returned)} returned · {format(plan.profit)} before gold · {format(plan.gold)} gold.
          {plan.perThousand !== null && ' Gross gain per 1,000 gold: ' + format(plan.perThousand) + ' ' + name(start) + '.'}</p>
        <ol>{plan.steps.map((s, i) => <li key={s.from}>Give {format(s.paid)} {name(s.from)} → receive {format(s.received)} {name(s.to)} · {format(s.gold)} gold
          {s.remaining > 0 && ' · ' + format(s.remaining) + ' ' + name(s.from) + (i ? ' left over' : ' held back')}</li>)}</ol>
      </details>;
    })}
  </section>;
}
