import React from 'react'
import { useWorkspace } from './workspaceStore.js'
import { usePings } from './pingStore.js'
import { toast, bus } from './api.js'
import { planFolderToggle, planFolderArm } from './folderLive.js'
import { hasTradeEngine as isDesktop } from './session.js'

// The one action behind a folder's "● 3/7" chip: stop the folder when any of it is live, otherwise
// arm every search in it (recursively) that fits under the live-search cap. When some don't fit, the
// toast offers "Replace others": stop that many live searches outside the folder and arm the rest.
// The store's `armed` flags are the truth; useLiveSync starts/stops the engine to match.
const cap = () => usePings.getState().engine.budgetMax || 20
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 'es'}`

export function toggleFolderLive(folderId) {
  if (!isDesktop) { toast('Live search runs in the desktop app', false); return null }
  const st = useWorkspace.getState()
  const plan = planFolderToggle(st.tree, folderId, cap())
  if (plan.action === 'none') { toast(plan.noSlug ? 'Open each search once so it has a search id, then go live' : 'No searches in this folder', false); return plan }
  if (plan.action === 'disarm') {
    const r = st.setArmed([], plan.disarm)
    toast(`Stopped ${plural(r.disarmed, 'search')}`)
    return plan
  }
  return applyArmPlan(folderId, plan)
}

// Right-click → Go live: all searches. Arms what is not yet live (never stops anything).
export function armFolderLive(folderId) {
  if (!isDesktop) { toast('Live search runs in the desktop app', false); return null }
  const plan = planFolderArm(useWorkspace.getState().tree, folderId, cap())
  if (plan.action === 'none') { toast(plan.noSlug ? 'Nothing to arm — open each search once first' : 'Everything here is already live', false); return plan }
  return applyArmPlan(folderId, plan)
}

function applyArmPlan(folderId, plan) {
  const r = useWorkspace.getState().setArmed(plan.arm, [])
  if (!plan.over) { toast(`Live: ${plural(r.armed, 'search')}${plan.noSlug ? ` · ${plan.noSlug} not run yet` : ''}`); return plan }
  const id = 'folder-live-over'
  const replace = () => {
    bus.emit({ id, dismiss: true })
    // Re-plan against the current tree: the user may have changed things while the toast was up.
    const now = planFolderArm(useWorkspace.getState().tree, folderId, cap())
    if (now.action !== 'arm') return
    const fresh = useWorkspace.getState().setArmed(now.arm.concat(now.rest || []), now.replace)
    toast(`Replaced ${fresh.disarmed} · live ${fresh.armed} more`)
  }
  const h = React.createElement
  bus.emit({ id, ttl: 12000, node: h('div', { className: 'ws-undo' },
    h('span', { className: 'ws-undo-text' }, `Live: ${r.armed} · ${plan.over} over the ${cap()}-search cap`),
    plan.replace.length ? h('button', { type: 'button', className: 'btn small primary', onClick: replace }, `Replace ${plan.replace.length} others`) : null) })
  return plan
}

// Live → "Stop all".
export function stopAllLive() {
  const n = useWorkspace.getState().disarmAll()
  toast(n ? `Stopped ${plural(n, 'search')}` : 'Nothing was live', !!n)
  return n
}
