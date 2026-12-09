import { useEffect, useMemo, useState } from 'react'
import TreeGlyph from './TreeGlyph.jsx'
import { FOLDER_ICONS } from '../lib/folderLive.js'
import { useCurrencies, iconUrl } from '../lib/icons.js'
import { useIconPicker, closeIconPicker, ART_ICONS, currencyGroups } from '../lib/iconPicker.js'

// The folder icon catalog: symbols, game items and every exchange currency (with its in-game icon),
// one click to apply. Opened by openIconPicker() (lib/iconPicker.js) from a folder's right-click menu.
const SECTIONS = [['currency', 'Currency'], ['items', 'Game items'], ['symbols', 'Symbols']]
const MAX_SHOWN = 240   // a full unfiltered list is ~550 icons; the search narrows it

export default function IconPicker() {
  const { open, value, title, onPick } = useIconPicker()
  const [section, setSection] = useState('currency')
  const [filter, setFilter] = useState('')
  const { list } = useCurrencies()
  const groups = useMemo(() => currencyGroups(list, filter), [list, filter])

  useEffect(() => {
    if (!open) return undefined
    setFilter('')
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeIconPicker() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  if (!open) return null
  const pick = (icon) => { onPick?.(icon); closeIconPicker() }
  let shown = 0

  return (
    <div className="ip-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) closeIconPicker() }}>
      <div className="ip-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="ip-head">
          <strong>{title}</strong>
          <div className="seg" role="tablist">
            {SECTIONS.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={section === k} className={`seg-btn ${section === k ? 'on' : ''}`} onClick={() => setSection(k)}>{label}</button>
            ))}
          </div>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={() => pick(undefined)}>Default</button>
          <button type="button" className="ws-mini on" aria-label="Close" title="Close (Esc)" onClick={closeIconPicker}>✕</button>
        </div>

        {section === 'currency' && (
          <>
            <input className="ws-filter-input ip-filter" autoFocus placeholder="Search currency, rune, omen, essence…" value={filter}
              onChange={e => setFilter(e.target.value)} spellCheck={false} />
            <div className="ip-body">
              {!list.length && <p className="muted ip-empty">The currency list loads with the market data.</p>}
              {groups.map(([group, items]) => {
                if (shown >= MAX_SHOWN) return null
                const slice = items.slice(0, MAX_SHOWN - shown)
                shown += slice.length
                return (
                  <section key={group} className="ip-group">
                    <div className="ip-group-head">{group}<span>{items.length}</span></div>
                    <div className="ip-grid">
                      {slice.map(c => {
                        const id = `cur:${c.name}`
                        return (
                          <button key={c.id || c.name} type="button" className={`ip-cell ${value === id ? 'on' : ''}`} title={c.name} aria-label={c.name} onClick={() => pick(id)}>
                            <img src={iconUrl(c.icon)} alt="" width={32} height={32} loading="lazy" />
                          </button>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
              {filter && !groups.length && list.length > 0 && <p className="muted ip-empty">Nothing called “{filter}”.</p>}
            </div>
          </>
        )}

        {section === 'items' && (
          <div className="ip-body">
            <div className="ip-grid labelled">
              {ART_ICONS.map(a => {
                const id = `art:${a.file}`
                return (
                  <button key={a.file} type="button" className={`ip-cell labelled ${value === id ? 'on' : ''}`} title={a.label} onClick={() => pick(id)}>
                    <TreeGlyph icon={id} size={36} /><span>{a.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {section === 'symbols' && (
          <div className="ip-body">
            <div className="ip-grid">
              {FOLDER_ICONS.map(i => (
                <button key={i} type="button" className={`ip-cell sym ${value === i ? 'on' : ''}`} title={i} aria-label={i} onClick={() => pick(i)}>
                  <TreeGlyph icon={i} size={24} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
