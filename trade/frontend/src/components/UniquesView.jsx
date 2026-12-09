import { useMemo, useRef, useState } from 'react'
import { api, fmt } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { matching } from '../lib/search.js'
import Wealth from './Wealth.jsx'
import LoadingRows from './LoadingRows.jsx'

// Economy → Uniques: unique item prices from poe2scout (backend/app/scoutuniques.py, cached an hour).
// The exchange digest has no uniques, so this is the app's only unique price — most useful in a
// league's first hours. Prices are in Exalted (poe2scout's base).
const EMPTY = []

export default function UniquesView({ league }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  // Refresh forces ONE re-pull from poe2scout; the app's periodic re-reads of this hook stay on the cache.
  const [force, setForce] = useState(0)
  const forceNext = useRef(false)
  const res = useApi(() => { const f = forceNext.current; forceNext.current = false; return api.uniques(f) }, [force])
  const data = res.data
  const items = data?.items ?? EMPTY
  const cats = useMemo(() => ['all', ...new Set(items.map(i => i.category).filter(Boolean))], [items])
  const shown = useMemo(() => matching(items, q, i => [`${i.name} ${i.base || ''}`])
    .filter(i => cat === 'all' || i.category === cat), [items, q, cat])

  return (
    <div className="single uniques">
      <div className="board-bar">
        <h2 style={{ margin: 0 }}>Uniques <span className="muted" style={{ fontWeight: 400 }}>· poe2scout prices{league ? ` · ${league}` : ''}</span></h2>
        <span className="spacer" />
        {data?.at && <span className="muted small">updated {fmt.age(Date.now() / 1000 - data.at)} ago</span>}
        <button type="button" className="btn small" disabled={res.busy} onClick={() => { forceNext.current = true; setForce(n => n + 1) }}>{res.busy ? 'Loading…' : 'Refresh'}</button>
      </div>
      {data?.stale && data?.error && <div className="notice">poe2scout is unreachable right now{items.length ? ' — showing the last prices fetched.' : '.'}</div>}
      <div className="row" style={{ margin: '12px 0 8px' }}>
        <input className="btn" data-cmd="uniques-filter" placeholder="Find a unique" value={q} onChange={e => setQ(e.target.value)} style={{ width: 240 }} />
        <select className="btn" value={cat} onChange={e => setCat(e.target.value)} aria-label="Category">
          {cats.map(c => <option key={c} value={c}>{c === 'all' ? 'All categories' : c}</option>)}
        </select>
      </div>
      {res.busy && !data ? <LoadingRows /> : items.length === 0 ? (
        <p className="hint">No unique prices for this league yet.</p>
      ) : (
        <table>
          <thead><tr><th>Unique</th><th>Base</th><th className="num">Price</th><th className="num" title="Listings poe2scout saw">Listed</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={4} className="empty small">{`No uniques match "${q}".`}</td></tr>}
            {shown.slice(0, 400).map(i => (
              <tr key={`${i.id}-${i.name}`}>
                <td>{i.icon && <img src={i.icon} alt="" width={20} height={20} style={{ verticalAlign: 'middle', marginRight: 6 }} loading="lazy" />}{i.name}</td>
                <td className="muted">{i.base || '–'}</td>
                <td className="num"><Wealth v={i.price_ex} cur="exalted" size={12} /></td>
                <td className="num">{i.quantity != null && i.quantity < 5 ? <span className="conf conf-mid" title="Few listings — rough price">{i.quantity}</span> : fmt.n(i.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
