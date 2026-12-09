import { useEffect, useMemo, useState } from 'react'
import { api, cleanErr, fmt, toast } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { matching } from '../lib/search.js'
import Cur from './Cur.jsx'
import Seg from './Seg.jsx'
import Toggle from './Toggle.jsx'
import Wealth from './Wealth.jsx'
import LoadingRows from './LoadingRows.jsx'
import ConfidenceBadge from './ConfidenceBadge.jsx'

// Economy → Spreads: what each market's spread has been — buy at the low, list at the high — read from what
// EXECUTED hour by hour (backend/app/flip.py: volume-weighted quartiles, so one misclick hour isn't a
// spread). Watch a pair with a threshold and lib/flipWatcher.js alerts when its spread opens past it.
const EMPTY = []
const WINDOWS = [[24, '24h'], [72, '3d'], [168, '7d']]
const COLS = [
  { key: 'pair', label: 'Pair', get: r => `${r.base_name} ${r.quote_name}` },
  { key: 'low', label: 'Buy ≈', num: true, get: r => r.low, title: 'What it has cost at the cheap end (25th percentile of traded hours)' },
  { key: 'high', label: 'Sell ≈', num: true, get: r => r.high, title: 'What it has sold for at the dear end (75th percentile of traded hours)' },
  { key: 'spread', label: 'Spread', num: true, get: r => r.spread_pct },
  { key: 'value', label: 'Traded / day', num: true, get: r => r.value_ref_per_day ?? -1 },
  { key: 'hours', label: 'Hours', num: true, cls: 'flip-narrow-hide', get: r => r.hours, title: 'Hours this market traded in the window' },
  { key: 'conf', label: 'Price', get: r => ({ stable: 2, volatile: 1, few: 0 })[r.confidence?.label] ?? -1 },
]

// "give 64 → get 19": the whole amounts to type into the exchange for that side.
// One line per side, never wrapping; the deviation shows only when the amounts are not exact.
function Hint({ side, h, give, get }) {
  const p = h?.short || h
  if (!p) return <div className="flip-hint"><span className="muted">{side}</span> –</div>
  const exact = Math.abs(p.dev_pct) < 0.005
  const dev = exact ? 'exact' : `${p.dev_pct > 0 ? '+' : '−'}${Math.abs(p.dev_pct).toFixed(2)}%`
  return (
    <div className="flip-hint" title={`${side}: enter ${p.give} for ${p.get} — ${dev} from the rate`}>
      <span className="muted">{side}</span> {p.give} <Cur id={give} size={12} /> → {p.get} <Cur id={get} size={12} />
      {!exact && <span className="muted"> {dev}</span>}
    </div>
  )
}

const key = (a, b) => [a, b].sort().join('|')

export default function FlipView() {
  const [hours, setHours] = useState(24)
  const [q, setQ] = useState('')
  const [hideFew, setHideFew] = useState(true)
  const [sort, setSort] = useState({ key: 'value', dir: 'desc' })
  const [watches, setWatches] = useState(null)
  const spreads = useApi(() => api.spreads(hours), [hours])
  const rows = spreads.data ?? EMPTY

  useEffect(() => {
    let live = true
    api.flipWatches().then(r => { if (live) setWatches(r.watches || []) }).catch(() => { if (live) setWatches([]) })
    return () => { live = false }
  }, [])
  const save = (next) => {
    setWatches(next)
    api.putFlipWatches(next).then(r => setWatches(r.watches)).catch(e => toast(cleanErr(e), false))
  }
  const watched = useMemo(() => new Map((watches || []).map(w => [key(w.base, w.quote), w])), [watches])
  const toggleWatch = (r) => {
    const k = key(r.base, r.quote)
    if (watched.has(k)) save(watches.filter(w => key(w.base, w.quote) !== k))
    else save([...(watches || []), { base: r.base, quote: r.quote, threshold_pct: Math.max(1, Math.round(r.spread_pct)) }])
  }
  const setThreshold = (w, v) => save(watches.map(x => (x === w ? { ...x, threshold_pct: Number(v) || 0 } : x)))

  const shown = useMemo(() => {
    const col = COLS.find(c => c.key === sort.key) || COLS[3]
    const dir = sort.dir === 'asc' ? 1 : -1
    return matching(rows, q, r => [`${r.base_name} ${r.quote_name} ${r.base} ${r.quote}`])
      .filter(r => !hideFew || r.confidence?.label !== 'few')
      .sort((a, b) => {
        const x = col.get(a), y = col.get(b)
        return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir
      })
  }, [rows, q, hideFew, sort])
  const byPair = useMemo(() => new Map(rows.map(r => [key(r.base, r.quote), r])), [rows])
  const toggleSort = (k) => setSort(s => (s.key === k ? { key: k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: k === 'pair' ? 'asc' : 'desc' }))
  const arrow = (k) => (sort.key === k ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '')

  return (
    <div className="single flip">
      <div className="board-bar">
        <h2 style={{ margin: 0 }}>Flip <span className="muted" style={{ fontWeight: 400 }}>· buy at the low, list at the high</span></h2>
        <span className="spacer" />
        <Seg value={hours} onChange={setHours} options={WINDOWS} title="How far back the spread is measured" />
      </div>

      <h3 style={{ marginTop: 16 }}>Watched pairs</h3>
      {watches == null ? null : watches.length === 0 ? (
        <p className="hint">Star a pair below to get an alert when its spread opens past your threshold.</p>
      ) : (
        <table>
          <thead><tr><th>Pair</th><th className="num">Spread now</th><th className="num">Alert at</th><th /></tr></thead>
          <tbody>
            {watches.map(w => {
              const r = byPair.get(key(w.base, w.quote))
              const open = r && r.spread_pct >= w.threshold_pct
              return (
                <tr key={key(w.base, w.quote)}>
                  <td><Cur id={w.base} name={r?.base_name} text /> <span className="muted">in</span> <Cur id={w.quote} name={r?.quote_name} text /></td>
                  <td className={`num ${open ? 'gain' : ''}`}>{r ? `${fmt.n(r.spread_pct, 1)}%` : <span className="muted">no trades</span>}</td>
                  <td className="num">
                    <input className="btn" type="number" min="0" step="0.5" style={{ width: 72 }} aria-label="Alert threshold, percent"
                      defaultValue={w.threshold_pct} onBlur={e => setThreshold(w, e.target.value)} /> %
                  </td>
                  <td className="num"><button type="button" className="btn small" onClick={() => save(watches.filter(x => x !== w))}>Remove</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      <div className="row" style={{ marginTop: 20, marginBottom: 8, alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>Spreads</h3>
        <span className="spacer" />
        <Toggle checked={hideFew} onChange={setHideFew} label="hide few-trade markets" />
        <input className="btn" data-cmd="flip-filter" placeholder="Filter by currency" value={q} onChange={e => setQ(e.target.value)} style={{ width: 220 }} />
      </div>
      {spreads.err && !spreads.data ? <div className="notice error">{spreads.err}</div>
        : spreads.busy && !spreads.data ? <LoadingRows />
          : rows.length === 0 ? <p className="hint">No market has traded enough hours yet — spreads appear once the exchange digest has a few hours of this league.</p>
            : (
              <table>
                <thead>
                  <tr>
                    <th aria-label="Watch" />
                    {COLS.map(c => (
                      <th key={c.key} title={c.title} className={`${c.cls ? c.cls + ' ' : ''}${c.num ? 'num ' : ''}sortable ${sort.key === c.key ? 'sorted' : ''}`}
                        aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                        onClick={() => toggleSort(c.key)}>{c.label}{arrow(c.key)}</th>
                    ))}
                    <th title="Whole amounts to type into the exchange (it takes integers only)">Enter</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.length === 0 && <tr><td colSpan={COLS.length + 2} className="empty small">Nothing matches.</td></tr>}
                  {shown.slice(0, 300).map(r => {
                    const on = watched.has(key(r.base, r.quote))
                    return (
                      <tr key={key(r.base, r.quote)}>
                        <td><button type="button" className={`btn small ${on ? 'primary' : ''}`} aria-pressed={on}
                          title={on ? 'Stop watching' : 'Watch: alert when the spread opens'} onClick={() => toggleWatch(r)}>{on ? '★' : '☆'}</button></td>
                        <td><Cur id={r.base} name={r.base_name} text /> <span className="muted">in</span> <Cur id={r.quote} name={r.quote_name} text /></td>
                        <td className="num">{fmt.rate(r.low)}</td>
                        <td className="num">{fmt.rate(r.high)}</td>
                        <td className="num"><b>{fmt.n(r.spread_pct, 1)}%</b></td>
                        <td className="num">{r.value_ref_per_day != null ? <Wealth v={r.value_ref_per_day} size={12} /> : '–'}</td>
                        <td className="num flip-narrow-hide">{r.hours}</td>
                        <td><ConfidenceBadge conf={r.confidence} /></td>
                        <td className="small"><Hint side="buy" h={r.buy_hint} give={r.quote} get={r.base} /><Hint side="sell" h={r.sell_hint} give={r.base} get={r.quote} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
      <p className="hint small" style={{ marginTop: 10 }}>Spreads come from the hourly exchange digest — what traded, not what is listed now. Gold fees aren&apos;t taken off.</p>
    </div>
  )
}
