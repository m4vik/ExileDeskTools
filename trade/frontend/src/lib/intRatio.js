// Whole amounts for the in-game exchange, which takes integers only: the (give, get) whose ratio is
// closest to `rate` (get per give). Mirrors backend/app/flip.py `integer_ratio` (tested there and in
// test/int-ratio.test.mjs) — the route steps arrive from the stream without it, so the client works
// it out per step rather than asking the server once per row.
//   side 'floor' — never ask for more than the market gives (a trade that fills now);
//   side 'any'   — nearest either way (a listing you post and wait on).
// Returns { give, get, devPct, short } where `short` is the smallest amounts within `tolPct`.
export function integerRatio(rate, { maxQty = 100, side = 'any', tolPct = 0.5 } = {}) {
  if (!(rate > 0) || !Number.isFinite(rate) || maxQty < 1) return null
  const cands = []
  const push = (give, get) => { if (give >= 1 && get >= 1) cands.push([give, get]) }
  if (rate >= 1) {
    for (let give = 1; give <= maxQty; give++) { const x = give * rate; push(give, Math.floor(x)); push(give, Math.ceil(x)) }
  } else {
    for (let get = 1; get <= maxQty; get++) { const x = get / rate; push(Math.floor(x), get); push(Math.ceil(x), get) }
  }
  const eps = 1e-12
  const rows = []
  for (const [give, get] of cands) {
    const dev = (get / give) / rate - 1
    if (side === 'floor' && dev > eps) continue
    rows.push({ abs: Math.abs(dev), size: Math.max(give, get), give, get, dev })
  }
  if (!rows.length) return null
  const best = rows.reduce((a, b) => (b.abs < a.abs - eps || (Math.abs(b.abs - a.abs) <= eps && b.size < a.size)) ? b : a)
  const within = rows.filter(r => r.abs * 100 <= tolPct + eps)
  const short = within.length ? within.reduce((a, b) => (b.size < a.size || (b.size === a.size && b.abs < a.abs)) ? b : a) : null
  const pack = (r) => ({ give: r.give, get: r.get, devPct: Math.round(r.dev * 100_000) / 1000 })
  return { ...pack(best), short: short ? pack(short) : null }
}

// The amounts to type, as text: "64 → 19 (−0.04%)". Prefers the short pair; '' when there is none.
export function ratioText(rate, opts) {
  const r = integerRatio(rate, opts)
  if (!r) return ''
  const p = r.short || r
  const dev = Math.abs(p.devPct) < 0.005 ? 'exact' : `${p.devPct > 0 ? '+' : '−'}${Math.abs(p.devPct).toFixed(2)}%`
  return `${p.give} → ${p.get} (${dev})`
}
