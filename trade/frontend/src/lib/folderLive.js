// Live search by folder: counts for the "● 3/7" chip, the plan for arming a whole folder under the
// live-search cap, and the alert settings a search inherits from its nearest folder. Pure (no React,
// no store), so the rules are testable on plain trees.
import { find, flatten } from './tree.js'

// Searches that can go live: a search with a slug (a ?q= row has never been run on the site).
const runnable = (n) => n.kind === 'search' && !!n.slug

// { live, total, runnable } over every search under `folder` (any depth).
export function folderCounts(folder) {
  const all = flatten(folder?.children || [], n => n.kind === 'search')
  return { live: all.filter(n => n.armed).length, total: all.length, runnable: all.filter(runnable).length }
}

// Every armed search in the tree (the engine's desired set; the cap counts these, not the engine's
// lagging socket count).
export const armedIds = (tree) => flatten(tree, n => n.kind === 'search' && n.armed && !!n.slug).map(n => n.id)

// What a click on a folder's chip should do.
//   action 'disarm'  — something in the folder is live: stop the whole folder;
//   action 'arm'     — arm `arm` (fits under the cap); `over` more would not fit, and disarming
//                      `replace` (live searches OUTSIDE this folder, oldest-listed first) would make room;
//   action 'none'    — nothing in the folder can go live (no slugs yet).
export function planFolderToggle(tree, folderId, cap = 20) {
  const f = find(tree, folderId)
  if (!f) return { action: 'none', arm: [], over: 0, replace: [], noSlug: 0 }
  const inside = flatten(f.children || [], n => n.kind === 'search')
  const liveInside = inside.filter(n => n.armed)
  if (liveInside.length) return { action: 'disarm', disarm: liveInside.map(n => n.id), arm: [], over: 0, replace: [], noSlug: 0 }
  return planFolderArm(tree, folderId, cap)
}

// Arm the folder's not-yet-live searches (already-live ones stay as they are) — the plan behind both a
// first chip click and "Replace others" (which runs after part of the folder is already live).
export function planFolderArm(tree, folderId, cap = 20) {
  const f = find(tree, folderId)
  if (!f) return { action: 'none', arm: [], over: 0, replace: [], noSlug: 0 }
  const inside = flatten(f.children || [], n => n.kind === 'search')
  const insideIds = new Set(inside.map(n => n.id))
  const want = inside.filter(n => runnable(n) && !n.armed)
  const noSlug = inside.filter(n => !runnable(n)).length
  if (!want.length) return { action: 'none', arm: [], over: 0, replace: [], noSlug }
  const others = armedIds(tree).filter(id => !insideIds.has(id))
  const liveInside = inside.filter(n => n.armed && runnable(n)).length
  const free = Math.max(0, cap - others.length - liveInside)
  const arm = want.slice(0, free).map(n => n.id)
  const over = want.length - arm.length
  // To fit the rest: disarm that many outside searches (never more than exist; a folder bigger than
  // the cap still leaves its tail un-armed).
  const replace = others.slice(0, Math.min(over, others.length))
  return { action: 'arm', arm, over, replace, rest: want.slice(arm.length, arm.length + replace.length).map(n => n.id), noSlug }
}

// The alert a search inherits: the nearest ancestor folder (closest first) that sets each field wins;
// a search's own `alert` beats every folder. Fields: tone (sound id), mute (no sound), os (OS
// notification on/off). Unset fields fall through to Settings → Notifications.
export function alertFor(tree, searchId) {
  const chain = ancestors(tree, searchId)
  if (!chain) return {}
  const out = {}
  for (const n of chain) {            // node itself first, then parent, grandparent…
    const a = n.alert || {}
    for (const k of ['tone', 'mute', 'os']) if (out[k] === undefined && a[k] !== undefined && a[k] !== null) out[k] = a[k]
  }
  return out
}

// [node, parent, grandparent, …] (closest first), or null when the id is not in the tree.
export function ancestors(nodes, id, trail = []) {
  for (const n of nodes || []) {
    if (n.id === id) return [n, ...trail.slice().reverse()]
    if (n.children) { const r = ancestors(n.children, id, [...trail, n]); if (r) return r }
  }
  return null
}

// The folder a search sits in (its nearest folder), for the ping card: { name, icon, color } or null.
export function folderOf(tree, searchId) {
  const chain = ancestors(tree, searchId)
  return chain?.slice(1).find(n => n.kind === 'folder') || null
}

// The nearest folder that sets an icon/color, so a sub-folder without its own look carries its parent's.
export function folderLook(tree, folderId) {
  const chain = ancestors(tree, folderId) || []
  const out = {}
  for (const n of chain) {
    if (n.kind !== 'folder') continue
    if (out.icon === undefined && n.icon) out.icon = n.icon
    if (out.color === undefined && n.color) out.color = n.color
  }
  return out
}

// The folder look choices (icon ids are rendered by FolderGlyph; `cur:<name>` is a currency icon).
export const FOLDER_ICONS = ['folder', 'star', 'bolt', 'gem', 'sword', 'shield', 'ring', 'flask', 'target', 'flame', 'crown', 'coin', 'chest', 'map', 'tablet', 'skull', 'key', 'hourglass', 'scroll', 'eye']
export const FOLDER_CURRENCY_ICONS = ['Divine Orb', 'Exalted Orb', 'Chaos Orb', 'Orb of Annulment', 'Regal Orb', 'Vaal Orb', 'Mirror of Kalandra']
export const FOLDER_COLORS = [
  { id: 'gold', label: 'Gold', hex: '#d6a84b' },
  { id: 'red', label: 'Red', hex: '#e0605a' },
  { id: 'orange', label: 'Orange', hex: '#e48a3c' },
  { id: 'green', label: 'Green', hex: '#5fb876' },
  { id: 'teal', label: 'Teal', hex: '#4db6ac' },
  { id: 'blue', label: 'Blue', hex: '#5b9be6' },
  { id: 'purple', label: 'Purple', hex: '#a07be0' },
  { id: 'pink', label: 'Pink', hex: '#e07ab5' },
]
export const colorHex = (id) => FOLDER_COLORS.find(c => c.id === id)?.hex || null
