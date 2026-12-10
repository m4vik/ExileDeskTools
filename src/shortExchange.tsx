import {useEffect, useState} from 'react';
import type {GoldFees} from '../shared/shortArbitrage';
import {ShortArbitrageView} from '../shared/shortArbitrageView';
import {read, subscribe} from './native';
import {useShortBooks} from './shortExchangeStore';
import {marketGet} from './vaalStreetData';

export function ShortExchange({compact = false}: {compact?: boolean}) {
  const books = useShortBooks();
  const [league, setLeague] = useState('');
  const [fees, setFees] = useState<GoldFees>();
  const [feeProblem, setFeeProblem] = useState(false);
  useEffect(() => {
    let active = true;
    const loadLeague = () => void read('league', '').then(value => {if (active) setLeague(value);}).catch(() => {});
    const sub = subscribe('league-changed', loadLeague);
    loadLeague();
    void marketGet<GoldFees>('/v1/market/exchange-fees').then(({body}) => {
      if (active) setFees(body);
    }).catch(() => {if (active) setFeeProblem(true);});
    return () => {active = false; void sub.then(stop => stop()).catch(() => {});};
  }, []);
  return <>
    {feeProblem && <small className="vsp-muted">Gold fees unavailable. Start ExileDesk Trade for estimates.</small>}
    <ShortArbitrageView books={books} league={league} fees={fees} compact={compact}/>
  </>;
}
