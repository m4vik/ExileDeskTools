/// <reference path="./desktop-bridge.d.ts" />
// The PoE Bulk Buyer extension on the embedded trade site (desktop only): its state and one switch.
// Main loads/unloads the extension and reloads the trade page, so the panel appears or goes at once.
import { useCallback, useEffect, useState } from 'react'
import { toast } from './api.js'

const bridge = () => (typeof window !== 'undefined' ? window.poe2desktop?.bulkBuyer : undefined)

export function useBulkBuyer() {
  const [state, setState] = useState({ available: false, enabled: false, loaded: false })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    bridge()?.get().then(s => { if (alive && s) setState(s) }).catch(() => {})
    return () => { alive = false }
  }, [])

  const toggle = useCallback(async () => {
    const b = bridge()
    if (!b || busy) return
    setBusy(true)
    try {
      const next = await b.set(!state.enabled)
      if (next) setState(next)
      if (next?.enabled && !next.loaded) toast('Bulk buyer could not be loaded', false)
    } catch (e) { toast(String(e?.message || e), false) } finally { setBusy(false) }
  }, [busy, state.enabled])

  return { ...state, busy, toggle, supported: Boolean(bridge()) }
}
