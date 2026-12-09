// Flip helpers (pure — test/int-ratio.test.mjs): the confidence badge the Board and the spread table
// draw, the watched-pair alert rule, and the new-league check.

// backend/app/flip.py `confidence` labels → the badge's text, CSS modifier and explanation.
const BADGES = {
  few: { text: 'few trades', cls: 'conf-mid', title: 'Few traded hours behind this price — treat it as a rough guide' },
  volatile: { text: 'volatile', cls: 'conf-lo', title: 'Hourly prices wander a lot — the next trade may be far from this one' },
  stable: { text: 'stable', cls: 'conf-hi', title: 'Traded steadily at a consistent price' },
}
export function confidenceBadge(conf) {
  const b = conf && BADGES[conf.label]
  return b ? { ...b, label: conf.label } : null
}

const pairKey = (a, b) => [a, b].sort().join('|')

// Which watched pairs just opened their spread past the threshold. A pair fires once when it crosses
// up, then re-arms only after it closes back under the threshold — no alert every poll while it stays
// open. `armed` is {pairKey: true while open}; returns the next one with the rows to alert on.
export function spreadAlerts(watches, rows, armed = {}) {
  const byPair = new Map((rows || []).map(r => [pairKey(r.base, r.quote), r]))
  const next = {}
  const fire = []
  for (const w of watches || []) {
    const k = pairKey(w.base, w.quote)
    const r = byPair.get(k)
    if (!r || r.spread_pct == null) { if (armed[k]) next[k] = true; continue }
    const open = r.spread_pct >= (w.threshold_pct ?? 0)
    if (open) {
      next[k] = true
      if (!armed[k]) fire.push({ watch: w, row: r })
    }
  }
  return { fire, armed: next }
}

// Permanent realms are not "a new league" (the same rule as backend leaguehistory.is_permanent_league).
const PERMANENT = /^(ssf )?(standard|hardcore)( \(.*\))?$|early access/i
export const isPermanentLeague = (id) => PERMANENT.test(String(id || '').trim())

// Leagues in `list` not seen before (`known` = ids seen so far; null on the very first run, which
// records silently). Hardcore/SSF twins of a new league are folded into it.
export function newLeagues(list, known) {
  const ids = (list || []).map(l => l.id).filter(Boolean)
  if (!known) return { fresh: [], known: ids }
  const seen = new Set(known)
  const fresh = (list || []).filter(l => l.id && !seen.has(l.id) && !isPermanentLeague(l.id) && !/^(hc|hardcore|ssf)\b/i.test(l.id))
  return { fresh, known: [...new Set([...known, ...ids])] }
}
