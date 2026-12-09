import { ignoredError } from './ignoredError.js'
import React, { useEffect } from 'react'
import { usePings } from './pingStore.js'
import { useWorkspace, loadWorkspace } from './workspaceStore.js'
import { toast, bus } from './api.js'
import { unlockSound } from './ping-sound.js'
import { notify, playAlert } from './notifications.js'
import { alertFor, folderOf } from './folderLive.js'
import { iconUrl } from './icons.js'
import './nav.js'
import { hasTradeEngine as isDesktop } from './session.js'
import { flatten } from './tree.js'
import { withRetry } from './retry.js'

const PING_TTL = 10000   // top-right ping banner auto-dismisses after 10s (or when a newer ping replaces it)

// Mounted once in App. Subscribes to the desktop live-search engine and turns each ping into a
// store entry plus a `notify('live', …)` — banner in the app's one toast stack (newest ping replaces
// the last, with a jump-to-Live action), sound, OS notification — each gated by Settings →
// Notifications. Inert on web.
// The ping's search's inherited folder alert (tone / mute / OS) and its folder's name.
const alertOf = (itemId) => alertFor(useWorkspace.getState().tree, itemId)
export const folderNameOf = (itemId) => folderOf(useWorkspace.getState().tree, itemId)?.name || ''
const itemLabel = (p) => p.item?.name || p.item?.typeLine || 'item'

// sound: false when the raw ping already played it (the normal desktop path).
const alertPing = (p, goLive, sound = true) => notify('live', {
  id: 'live-ping', ttl: PING_TTL, tag: p.pingId, alert: alertOf(p.itemId), sound,
  title: `Ping: ${itemLabel(p)}${folderNameOf(p.itemId) ? ` · ${folderNameOf(p.itemId)}` : ''}`,
  body: p.price ? `${p.price.amount} ${p.price.currency} · ${p.online}` : p.online,
  node: bannerEl(p, () => { bus.emit({ id: 'live-ping', dismiss: true }); goLive?.() }),
  onOpen: () => goLive?.(),
})
export function useLiveWiring(goLive) {
  useEffect(() => {
    // Dev/test hook (stripped from production builds): inject a synthetic ping to validate
    // the alert UI in a plain browser where the desktop engine isn't present.
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      window.__arbiterTestPing = (p) => {
        const ping = p || { pingId: `p_test_${Date.now()}`, itemId: 'test', searchId: 'test',
          listingId: `test_${Date.now()}`, item: { name: 'Divine Orb', typeLine: 'Divine Orb' },
          price: { amount: 3, currency: 'chaos' }, account: 'TestSeller', online: 'online',
          indexedAt: Date.now(), receivedAt: Date.now(), token: null, tokenExp: Date.now() + 3e5,
          flags: { gone: false, inDemand: true } }
        usePings.getState().addPing(ping)
        alertPing(ping, goLive)
      }
    }
    // Unlock WebAudio on the first user gesture (browser autoplay policy).
    const unlock = () => { unlockSound(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    if (!isDesktop) return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }

    const st = usePings.getState()
    // Sound first: the engine reports a socket's 'new ids' before it fetches the listings. Searches
    // whose ids arrived within the last few seconds already sounded; the detailed ping stays silent.
    const sounded = new Map()   // itemId -> at
    const offRaw = window.poe2desktop.trade.onPingRaw?.((r) => {
      if (!r?.itemId) return
      sounded.set(r.itemId, Date.now())
      playAlert('live', alertOf(r.itemId))
    })
    const offPing = window.poe2desktop.trade.onPing((p) => {
      const before = usePings.getState().pings.length
      st.addPing(p)
      const after = usePings.getState().pings.length
      if (after === before) return   // deduped — don't re-alert

      const at = sounded.get(p.itemId)
      alertPing(p, goLive, !(at && Date.now() - at < 15000))
    })
    // The in-game travel hotkey: mirror its outcome on the ping's button; say so when there was nothing to do.
    const offHotkey = window.poe2desktop.trade.onHotkeyTeleport?.((r) => {
      const ps = usePings.getState()
      if (r?.pingId) ps.setTravel(r.pingId, r.ok === null ? 'sending' : r.ok ? 'ok' : r.reason === 'rate' ? 'rate' : r.status ? 'gone' : 'error')
      if (r?.ok === false) {
        const msg = r.reason === 'none' ? 'No fresh ping to travel to' : r.reason === 'rate' ? `Travel rate-limited, retry in ${r.retryAfter || 30}s` : 'Travel failed: sold or contested'
        toast(msg, false)
        notify('live', { title: msg, body: 'Travel hotkey', tag: 'hotkey-travel', sound: false })   // OS notification when Settings has it on
      }
    })
    const offEngine = window.poe2desktop.trade.onEngineState((e) => usePings.getState().setEngine(e))
    // Per-search connection state (live / auth / reconnecting / error) drives the Live button
    // label, so an expired session or a dropped socket is visible instead of a stuck "Live …".
    const offSearch = window.poe2desktop.trade.onSearchState((s) => usePings.getState().setSearchState(s))
    const offErr = window.poe2desktop.trade.onEngineError((e) => { if (e?.message && !e.quiet) toast(e.message, false) })
    return () => { offRaw?.(); offHotkey?.(); offPing?.(); offEngine?.(); offSearch?.(); offErr?.(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [goLive])
}

// Keep the live-search ENGINE reconciled to the DB: every search node with armed:true (and
// a slug) should be running; everything else stopped. Runs on load (resume across restarts)
// and whenever the armed set changes. The DB (trading_workspace) is the single source of
// truth for go-live state; the engine is a slave to it.
let rearmLive = null
// Start every armed watch the engine is not running (after the account was reconnected, the watches
// the trade site rejected start again).
export const restartLive = () => rearmLive?.()

export function useLiveSync(league) {
  useEffect(() => {
    if (!isDesktop) return
    if (!useWorkspace.getState().loaded) loadWorkspace()
    let lastKey = ''
    const starting = new Map()
    const armedNodes = () => flatten(useWorkspace.getState().tree, n => n.kind === 'search' && n.armed && n.slug)
    const reconcile = () => {
      const st = useWorkspace.getState()
      if (!st.loaded || !league) return
      const armed = armedNodes()
      const desired = armed.map(n => n.id).sort()
      const key = league + '|' + desired.join(',')
      if (key === lastKey) return
      lastKey = key
      for (const id of starting.keys()) if (!desired.includes(id)) starting.delete(id)
      const current = new Set(usePings.getState().engine.activeIds || [])
      armed.forEach(n => {
        if (current.has(n.id) || starting.has(n.id)) return
        const token = Symbol(), owns = () => starting.get(n.id) === token
        starting.set(n.id, token)
        withRetry(() => {
          if (!owns() || usePings.getState().engine.activeIds?.includes(n.id)) return
          usePings.getState().setSearchState({ itemId: n.id, state: 'connecting' })
          return window.poe2desktop.trade.startSearch(n.id, league, n.slug, n.type)
        }, { onFail: () => { if (owns()) usePings.getState().clearSearchState(n.id) } })
          .then(r => { if (owns() && r && !r.ok && r.reason === 'budget') { useWorkspace.getState().setField(n.id, { armed: false }); toast('Live-search cap reached — stop one first', false) } })
          .catch(() => {
            if (owns()) {
              lastKey = ''
              usePings.getState().setSearchState({ itemId: n.id, state: 'reconnecting' })
            }
            ignoredError('start live search')
          })
          .finally(() => { if (owns()) starting.delete(n.id) })
      })
      current.forEach(id => { if (!desired.includes(id)) window.poe2desktop.trade.stopSearch(id).catch(() => ignoredError('stop live search')) })
    }
    const unsubWs = useWorkspace.subscribe(reconcile)
    const unsubEng = usePings.subscribe((s, p) => { if ((s.engine.activeIds || []).length !== (p.engine.activeIds || []).length) reconcile() })
    reconcile()
    const rearm = () => { lastKey = ''; reconcile() }
    rearmLive = rearm
    return () => { starting.clear(); unsubWs(); unsubEng(); if (rearmLive === rearm) rearmLive = null }
  }, [league])
}

// The banner is a REACT node rendered inside the toast stack. Built with createElement to keep
// this a plain .js module.
function bannerEl(p, onOpen) {
  const h = React.createElement
  return h('div', { className: 'ping-banner' },
    h('span', { className: `pb-dot ${p.online}` }),
    p.item?.icon ? h('img', { className: 'pb-icon', src: iconUrl(p.item.icon), alt: '', width: 28, height: 28 }) : null,
    h('div', { className: 'pb-main' },
      h('div', { className: 'pb-name' }, `Ping: ${itemLabel(p)}`),
      h('div', { className: 'pb-sub muted' }, [p.price ? `${p.price.amount} ${p.price.currency}` : null, p.online, folderNameOf(p.itemId) || null].filter(Boolean).join(' · '))),
    h('button', { className: 'btn small primary pb-go', onClick: onOpen }, 'Open'))
}
