import React, { useMemo, useState } from 'react'
import Seg from './Seg.jsx'
import { matching, norm } from '../lib/search.js'
import { THEME_ORDER } from '../lib/regex/atlas.js'

// A filterable list of modifiers; click a row to pick it. Picked rows sit at the top so the
// selection is always in view, but the order only changes when the filter changes or the
// pointer leaves the list, never under the cursor. `hide` (a Set of ids) drops the other list's
// picks. A picked mod whose table row offers a minimum (`num`) gets a small minimum box at the
// row's end (blank = any roll). `selected` is a Map or Set of ids (a Map carries the minimums).
// Rows show the mod's text with # where the roll goes, as the tooltip does.
//
// `atlas` (Map id → { side, name, theme }, lib/regex/atlas.js) switches on ExileDesk's Atlas layout:
// an All / Prefixes / Suffixes filter, rows grouped by theme under a "Selected" group, and each row
// marked with the side it rolls on.
const SIDES = [['all', 'All'], ['Prefix', 'Prefixes'], ['Suffix', 'Suffixes']]
const groupRank = name => {
  const index = THEME_ORDER.indexOf(name)
  return index < 0 ? THEME_ORDER.length : index
}
const grade = priority => priority >= 4 ? 'Top bonus' : priority > 0 ? 'Bonus'
  : priority <= -4 ? 'High risk' : priority < 0 ? 'Risk' : 'Neutral'

function ModPicker({ mods, selected, hide, onToggle, onMin, header, children, cmd, atlas, title,
  priorityDirection, favoritesOnly = false, onStar, starred }) {
  const [filter, setFilter] = useState('')
  const [side, setSide] = useState('all')
  const filterKey = norm(filter)
  // Snapshot the selection used to rank the list. Toggling a row updates its
  // controls immediately, while its position stays put until the pointer leaves.
  const snapshot = () => ({ mods, hide, selected, filter, filterKey, side })
  const [order, setOrder] = useState(snapshot)
  if (order.mods !== mods || order.hide !== hide || order.filterKey !== filterKey || order.side !== side) setOrder(snapshot())
  const shown = useMemo(() => {
    const pool = order.mods.filter(m => !(order.hide?.has(m.id) && !order.selected.has(m.id)))
      .filter(m => !favoritesOnly || selected.has(m.id))
      .filter(m => !atlas || order.side === 'all' || [order.side, 'Both'].includes(atlas.get(m.id)?.side))
    const kept = matching(pool, order.filter, m => [m.text])
    return [...kept.filter(m => order.selected.has(m.id)), ...kept.filter(m => !order.selected.has(m.id))]
  }, [order, atlas, favoritesOnly, selected])
  const groups = useMemo(() => {
    if (!atlas) return null
    const byPriority = m => atlas.get(m.id)?.priority ?? 0
    const direction = priorityDirection === 'danger' ? 1 : -1
    const picked = priorityDirection ? [] : shown.filter(m => order.selected.has(m.id))
    const rest = priorityDirection ? [...shown].sort((a, b) => direction * (byPriority(a) - byPriority(b)))
      : shown.filter(m => !order.selected.has(m.id))
    const byTheme = new Map()
    for (const m of rest) {
      const theme = atlas.get(m.id)?.theme || 'Other'
      const label = priorityDirection ? grade(byPriority(m)) + ' · ' + theme : theme
      if (!byTheme.has(label)) byTheme.set(label, {theme, list: []})
      byTheme.get(label).list.push(m)
    }
    const themed = [...byTheme].sort(([, a], [, b]) =>
      (priorityDirection ? direction * (byPriority(a.list[0]) - byPriority(b.list[0])) : 0)
      || groupRank(a.theme) - groupRank(b.theme))
      .map(([label, group]) => [label, group.list])
    return [...(picked.length ? [['Selected', picked]] : []), ...themed]
  }, [atlas, shown, order, priorityDirection])
  const hasSides = useMemo(() => !!atlas && [...atlas.values()].some(a => a.side), [atlas])
  const minOf = (id) => (selected instanceof Map ? selected.get(id) : 0) || ''
  const row = (m) => {
    const on = selected.has(m.id)
    const a = atlas?.get(m.id)
    const favorite = starred?.has(m.id) ?? false
    const tone = a?.priority >= 4 ? 'top' : a?.priority > 0 ? 'good' : a?.priority < 0 ? 'bad' : ''
    return (
      <div key={m.id} className={`rx-row ${on ? 'on' : ''}`} data-tone={tone}>
        <div className="rx-mod-action" role="option" aria-label={m.text} aria-selected={on} tabIndex={0}
             onClick={() => onToggle(m.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(m.id) } }}>
          <span className="rx-text">{m.text}</span>
          {a && <span className="rx-affix" data-side={a.side || 'unknown'}
                      title={a.name ? `${a.side} · ${a.name}` : a.side || 'Affix side unverified'}>
            {a.side === 'Both' ? 'Prefix / Suffix' : a.side || 'Unverified'}
          </span>}
        </div>
        {on && onMin && m.num && (
          <input className="rx-min" type="number" inputMode="numeric" min="0" max="99" placeholder="min" value={minOf(m.id)}
                 aria-label={`Minimum roll for ${m.text}`}
                 onChange={e => onMin(m.id, Math.max(0, Math.min(99, Math.floor(Number(e.target.value) || 0))))} />
        )}
        {onStar && <button className="rx-star" type="button" aria-pressed={favorite}
                           aria-label={`${favorite ? 'Remove from' : 'Add to'} BIS: ${m.text}`}
                           title={favorite ? 'Remove from BIS' : 'Add to BIS'} onClick={() => onStar(m.id)}>
          <span aria-hidden="true">{favorite ? '★' : '☆'}</span>
        </button>}
      </div>
    )
  }
  return (
    <div className={`rx-picker rx-surface ${atlas ? 'atlas' : ''}${favoritesOnly ? ' rx-bis' : ''}`}>
      <div className="rx-head"><span className="settings-sub" title={title}>{header}</span>{children}</div>
      {(!favoritesOnly || selected.size > 0) && <div className="rx-filter-row">
        <input className="ws-filter-input" data-cmd={cmd} value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter modifiers" spellCheck={false} />
        {hasSides && <Seg value={side} options={SIDES} onChange={setSide} title="Which side of the item the mod rolls on" />}
      </div>}
      <div className="rx-list" role="listbox" tabIndex={-1} aria-multiselectable="true" aria-label={header} onMouseLeave={() => setOrder(snapshot())}>
        {favoritesOnly && !selected.size && <p className="rx-empty">Star a modifier in Include or Exclude to require it.</p>}
        {groups
          ? groups.map(([title, list]) => (
              <div key={title} className="rx-group" role="group" aria-label={title}>
                <div className="rx-group-head" aria-hidden="true">{title}<span className="rx-group-n">{list.length}</span></div>
                {list.map(row)}
              </div>
            ))
          : shown.map(row)}
      </div>
    </div>
  )
}

export default React.memo(ModPicker)
