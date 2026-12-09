import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Tree } from 'react-arborist'
import { useWorkspace, HISTORY_SYS, initialOpenState } from '../lib/workspaceStore.js'
import { filterHits } from '../lib/tree.js'
import { folderCounts, folderLook, colorHex } from '../lib/folderLive.js'
import { toggleFolderLive } from '../lib/folderActions.js'
import { hasTradeEngine as isDesktop } from '../lib/session.js'
import TreeGlyph from './TreeGlyph.jsx'

const relative = (ts) => {
  const s = Math.max(0, (Date.now() - ts) / 1000)
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`
}
// The row's glyph id (TreeGlyph): a folder shows its chosen icon (or its parent folder's), a search its state.
const rowIcon = (d, look, open) => d.kind === 'folder' ? (d.sys === HISTORY_SYS ? 'history' : look.icon || (open ? 'folderOpen' : 'folder')) : d.degraded ? 'warn' : d.slug ? 'search' : d.q ? 'note' : 'pencil'

// The folder's "● 3/7" live chip: live searches / all searches inside (any depth). Click = whole folder
// live, again = whole folder stopped (folderActions.toggleFolderLive). Desktop only.
function FolderLiveChip({ folder }) {
  const c = folderCounts(folder)
  if (!c.total) return null
  const on = c.live > 0
  const title = on ? `${c.live} of ${c.total} live — click to stop this folder` : c.runnable ? `Click to put all ${c.runnable} searches in this folder live` : 'Open each search once so it has a search id, then it can go live'
  return (
    <button type="button" className={`ws-folder-live ${on ? 'on' : ''}`} title={title} aria-pressed={on}
      onClick={e => { e.stopPropagation(); toggleFolderLive(folder.id) }} onKeyDown={e => e.stopPropagation()}>
      <span className="dot" aria-hidden="true">●</span>{c.live}/{c.total}
    </button>
  )
}
const rowTitle = (d) => {
  if (d.kind === 'folder' || !d.ts) return undefined
  const parts = [d.item?.rarity, d.item?.itemClass].filter(Boolean)
  const when = `checked ${relative(d.ts)}`
  return d.degraded ? `${parts.join(' · ')}${parts.length ? ' · ' : ''}${when} · newer than the app's item data — opens the blank trade page` : `${parts.join(' · ')}${parts.length ? ' · ' : ''}${when}`
}

// The workspace file-tree, extracted so BOTH the Workspace and Live tabs render the exact
// same UI off the DB: react-arborist with drag-reorder, folder collapse, inline rename, and
// active-row highlight. Each host supplies its own row-click behavior and trailing controls
// (Workspace: rename/delete/new-here; Live: the Go-live toggle) via context, plus optional
// right-click + keyboard handlers. `filter` narrows rows by name/item name (folders holding a
// match auto-expand); `onKey(e, node)` runs first for host shortcuts (F2, ⌫, ⌘N…).
const RowCtx = React.createContext({ onSelect: () => {}, renderTrailing: () => null, onContext: null })

function Node({ node, style, dragHandle }) {
  const d = node.data
  const isFolder = d.kind === 'folder'
  const active = useWorkspace(s => s.activeId) === d.id
  const tree = useWorkspace(s => s.tree)
  const look = isFolder ? folderLook(tree, d.id) : {}
  const tint = isFolder ? colorHex(look.color) : null
  const { onSelect, renderTrailing, onContext, compact } = React.useContext(RowCtx)
  const cls = ['ws-node', isFolder ? 'folder' : 'search', active ? 'active' : '', d.done ? 'done' : '',
    node.willReceiveDrop ? 'drop-target' : '', node.isDragging ? 'dragging' : '', node.isFocused ? 'focused' : '', node.isSelected ? 'selected' : ''].join(' ')
  return (
    <div className={cls} style={style} ref={dragHandle} role="treeitem" tabIndex={node.isFocused ? 0 : -1} aria-level={node.level + 1} data-id={d.id}
      aria-expanded={isFolder ? node.isOpen : undefined} aria-selected={active || undefined}
      onKeyDown={e => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          e.stopPropagation()
          e.currentTarget.click()
        }
      }}
      onClick={e => {
        if (e.target.closest('.ws-confirm')) e.stopPropagation()
        else if (isFolder) node.toggle()
        else onSelect(d.id, node)
      }}
      onContextMenu={onContext ? (e) => { e.preventDefault(); e.stopPropagation(); node.focus(); onContext(e, d, node) } : undefined}>
      <span className="ws-grip" aria-hidden="true" title="Drag to move">⋮⋮</span>
      <span className="ws-caret">{isFolder ? (node.isOpen ? '▾' : '▸') : ''}</span>
      <span className="ws-icon" title={rowTitle(d)} style={tint ? { color: tint } : undefined}><TreeGlyph icon={rowIcon(d, look, node.isOpen)} size={15} /></span>
      {node.isEditing ? (
        <input className="ws-edit" autoFocus defaultValue={d.name} aria-label="Rename"
          onClick={e => e.stopPropagation()}
          onBlur={e => node.submit(e.target.value)}
          onKeyDown={e => {
            e.stopPropagation();
            if (e.key === 'Enter') node.submit(e.currentTarget.value);
            if (e.key === 'Escape') node.reset()
          }} />
      ) : (
        <span className="ws-name" title={rowTitle(d)}>{d.name}</span>
      )}
      {!isFolder && d.live && <span className="live-badge">live</span>}
      {!isFolder && d.origin === 'ee2' && <span className="ws-chip ee2" title="Captured from an ExiledExchange2 price check">EE2</span>}
      {!isFolder && d.ts && d.q != null && !compact && <span className="ws-age" title={rowTitle(d)}>{relative(d.ts).replace(' ago', '')}</span>}
      {isFolder && d.sys === HISTORY_SYS && <span className="ws-count" title="Entries for the current league">{(d.children || []).length}</span>}
      <span className="spacer" />
      {isFolder && isDesktop && d.sys !== HISTORY_SYS && <FolderLiveChip folder={d} />}
      {isFolder && (d.alert?.mute) && <span className="ws-muted" title="Pings from this folder are silent"><TreeGlyph icon="mute" size={12} /></span>}
      {compact ? renderTrailing(d, node) : <span className="ws-trailing">{renderTrailing(d, node)}</span>}
    </div>
  )
}

export default function SearchTree({ onSelect = () => {}, renderTrailing = () => null, onContext = null, onKey = null, onDelete = null, filter = '', treeRef = null, compact = false }) {
  const tree = useWorkspace(s => s.tree)
  const league = useWorkspace(s => s.league)
  const ee2Present = useWorkspace(s => s.ee2Present)
  // The history folder shows only the rows captured under the top-bar league (other leagues stay
  // stored, counted against the cap, and reappear when the league switches back).
  const data = useMemo(() => tree
    .filter(n => !(n.kind === 'folder' && n.sys === HISTORY_SYS && !ee2Present && !(n.children || []).length))
    .map(n => (n.kind === 'folder' && n.sys === HISTORY_SYS)
      ? { ...n, children: (n.children || []).filter(c => !c.league || !league || c.league === league) } : n), [tree, league, ee2Present])
  const move = useWorkspace(s => s.move)
  const rename = useWorkspace(s => s.rename)
  const toggleOpen = useWorkspace(s => s.toggleOpen)
  const loaded = useWorkspace(s => s.loaded)
  // Folders open as the store remembers them (arborist would otherwise open every folder on every
  // mount); the ExiledExchange2 History folder always starts collapsed — it's a log, not the work.
  // arborist reads this once at mount, so the tree is keyed on `loaded` to mount with the real tree.
  const initialOpen = useMemo(() => initialOpenState(tree), [tree])
  const hits = useMemo(() => filterHits(data, filter), [data, filter])
  const wrap = useRef(null)
  const [dims, setDims] = useState({ w: 260, h: 480 })

  useEffect(() => {
    const el = wrap.current; if (!el) return
    const ro = new ResizeObserver(() => setDims({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el); return () => ro.disconnect()
  }, [])

  // Host shortcuts run in the capture phase so they win over react-arborist's own bindings
  // (its Enter starts a rename; ours opens the search). Inputs (the inline rename) are skipped.
  const keyCapture = (e) => {
    if (!onKey || e.target.closest('input, textarea')) return
    const api = treeRef?.current
    onKey(e, api?.focusedNode || null, api)
  }

  return (
    <div className="ws-tree" ref={wrap} onKeyDownCapture={keyCapture}>
      <RowCtx.Provider value={{ onSelect, renderTrailing, onContext, compact }}>
        <Tree key={loaded ? 'loaded' : 'loading'} ref={treeRef} data={data} idAccessor="id" childrenAccessor="children"
          width={dims.w} height={dims.h} rowHeight={30} indent={14} rowClassName="ws-row"
          searchTerm={filter} searchMatch={(node) => hits.has(node.data.id)}
          openByDefault={false} initialOpenState={initialOpen} onToggle={toggleOpen}
          onMove={({ dragIds, parentId, index }) => dragIds.forEach((id, i) => move(id, parentId, index + i))}
          onRename={({ id, name }) => rename(id, name)}
          onDelete={onDelete ? ({ ids }) => ids.forEach(onDelete) : undefined}
          onActivate={(node) => { if (node.data.kind !== 'folder') onSelect(node.data.id, node) }}>
          {Node}
        </Tree>
      </RowCtx.Provider>
    </div>
  )
}
