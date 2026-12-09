import React from 'react'
import { api, bus, fmt, surface } from './api.js'
import { ignoredError } from './ignoredError.js'
import { nav } from './nav.js'
import { notify } from './notifications.js'
import { useStatus } from './statusStore.js'
import { newLeagues, spreadAlerts } from './flip.js'

// Two background checks App starts once (plain createElement: this file is not JSX):
//  · watched pairs (Economy → Spreads): every 10 min, alert when a pair's spread opens past its threshold;
//  · the trade league list: every 30 min, alert once when a new challenge league appears.
// Both go through notify('signals', …) so Settings → Notifications governs them, and both stay quiet on
// any failure (offline, backend restarting).
const SPREAD_EVERY_MS = 10 * 60_000
const LEAGUE_EVERY_MS = 30 * 60_000
const KNOWN_KEY = 'exiledesk.knownLeagues'

const h = React.createElement
const banner = (id, title, sub, action, run) => h('div', { className: 'ping-banner' },
  h('span', { className: 'pb-dot online' }),
  h('div', { className: 'pb-main' },
    h('div', { className: 'pb-name' }, title),
    h('div', { className: 'pb-sub muted' }, sub)),
  h('button', { type: 'button', className: 'btn small primary pb-go', onClick: () => { bus.emit({ id, dismiss: true }); run() } }, action))

let armed = {}
export async function checkSpreads() {
  const { watches } = await api.flipWatches()
  if (!watches?.length) return
  const rows = await api.spreads(24)
  const r = spreadAlerts(watches, rows, armed)
  armed = r.armed
  for (const { row } of r.fire) {
    const title = `Spread open: ${row.base_name} / ${row.quote_name}`
    const sub = `${fmt.n(row.spread_pct, 1)}% · buy ≈${fmt.rate(row.low)} · sell ≈${fmt.rate(row.high)} ${row.quote_name}`
    const open = () => nav.goEconomy('spreads')
    notify('signals', { title, body: sub, id: `flip-${row.base}-${row.quote}`, tag: `flip-${row.base}-${row.quote}`, ttl: 15000, onOpen: open,
      node: banner(`flip-${row.base}-${row.quote}`, `◆ ${title}`, sub, 'Open', open) })
  }
}

const readKnown = () => { try { return JSON.parse(localStorage.getItem(KNOWN_KEY) || 'null') } catch { return null } }
const writeKnown = (ids) => { try { localStorage.setItem(KNOWN_KEY, JSON.stringify(ids)) } catch { ignoredError('save known leagues') } }

export async function checkLeagues() {
  const list = await api.leagues()
  if (!Array.isArray(list) || !list.length) return
  const { fresh, known } = newLeagues(list, readKnown())
  writeKnown(known)
  for (const l of fresh) {
    const name = l.text || l.id
    const use = async () => {
      try {
        await surface(useStatus.getState().saveSettings({ league: l.id }), `Switched to ${name}`)
        await useStatus.getState().refresh?.()
      } catch { ignoredError('switch to new league') }
    }
    notify('signals', { title: `New league: ${name}`, body: 'It is on the trade site now. Switch to it from the league picker.',
      id: `league-${l.id}`, tag: `league-${l.id}`, ttl: 60_000, onOpen: use,
      node: banner(`league-${l.id}`, `◆ New league: ${name}`, 'Live on the trade site', 'Switch', use) })
  }
}

export function startFlipWatchers() {
  const safe = (fn, what) => () => fn().catch(() => ignoredError(what))
  const spreads = safe(checkSpreads, 'check watched spreads')
  const leagues = safe(checkLeagues, 'check new leagues')
  const t0 = setTimeout(() => { spreads(); leagues() }, 20_000)   // after boot settles
  const a = setInterval(spreads, SPREAD_EVERY_MS)
  const b = setInterval(leagues, LEAGUE_EVERY_MS)
  return () => { clearTimeout(t0); clearInterval(a); clearInterval(b) }
}
