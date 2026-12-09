// The folder icon catalog (components/IconPicker.jsx): one picker for the whole app, opened from a
// folder's right-click menu in Workspace or Live. `onPick(icon)` receives the icon id the tree stores
// on the folder: a symbol ('chest'), bundled game art ('art:waystone.png') or a currency
// ('cur:Chaos Orb'), or undefined for the default folder.
import { create } from 'zustand'

export const useIconPicker = create(() => ({ open: false, value: undefined, title: '', onPick: null }))

export function openIconPicker({ value, title = 'Folder icon', onPick }) {
  useIconPicker.setState({ open: true, value, title, onPick })
}

export function closeIconPicker() {
  useIconPicker.setState({ open: false, onPick: null })
}

// Game art bundled with the app (public/regex-art): items the currency list doesn't carry.
export const ART_ICONS = [
  { file: 'waystone.png', label: 'Waystone' },
  { file: 'abyss.png', label: 'Abyss Tablet' },
  { file: 'breach.png', label: 'Breach Tablet' },
  { file: 'delirium.png', label: 'Delirium Tablet' },
  { file: 'ritual.png', label: 'Ritual Tablet' },
  { file: 'expedition.webp', label: 'Expedition Tablet' },
]

// Currency groups in the order a player looks for them; anything else follows alphabetically.
const GROUP_ORDER = ['Currency', 'Fragments', 'Essences', 'Runes', 'Soul Cores', 'Omens', 'Ritual', 'Breach', 'Delirium', 'Expedition', 'Abyss']

/** Currencies with an icon, grouped by category and filtered by name: [[group, [{id,name,icon}]]]. */
export function currencyGroups(list, filter = '') {
  const q = filter.trim().toLowerCase()
  const groups = new Map()
  for (const c of list || []) {
    if (!c?.icon || !c.name) continue
    if (q && !c.name.toLowerCase().includes(q)) continue
    const g = c.category || c.group || 'Other'
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g).push(c)
  }
  const rank = (g) => { const i = GROUP_ORDER.indexOf(g); return i < 0 ? GROUP_ORDER.length : i }
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([g, items]) => [g, items.sort((a, b) => a.name.localeCompare(b.name))])
}
