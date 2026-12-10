import { useEffect, useMemo, useRef, useState } from 'react'
import Toggle from './Toggle.jsx'
import Seg from './Seg.jsx'
import ModPicker from './ModPicker.jsx'
import RegexResult from './RegexResult.jsx'
import Num from './Num.jsx'
import { useStatus, ensureSettings } from '../lib/statusStore.js'
import { useAutosave } from '../lib/hooks.js'
import { toast, copyText } from '../lib/api.js'
import { nav } from '../lib/nav.js'
import { useWorkspace } from '../lib/workspaceStore.js'
import { generate, query, merge, defaults } from '../lib/regex/index.js'
import { annotate } from '../lib/regex/atlas.js'
import { modPriority } from '../lib/regexModPriority.js'
import { PRESETS, applyPreset } from '../lib/regex/presets.js'
import { tabletPool, pickedKinds } from '../lib/regex/tabletPool.js'
import waystoneTable from '../data/regex/waystone.json'
import tabletTable from '../data/regex/tablet.json'
import relicTable from '../data/regex/relic.json'

// Trading → Regex: the in-game search-string builder (docs/regex-filters-plan.md). Pick a kind,
// set what to match, copy the string. Everything is computed locally from the shipped tables;
// the settings live in the user's settings blob under `regex_tools`.
const TABLES = { waystone: waystoneTable, tablet: tabletTable, relic: relicTable }
const KIND_NAMES = { waystone: 'Waystone', tablet: 'Tablet', relic: 'Relic' }
// ExileDesk's Atlas look: the item kinds and tablet types as picture tiles (art in public/regex-art).
const KIND_TILES = [
  { key: 'waystone', label: 'Waystones', art: '/regex-art/waystone.png', hint: 'Tier, revives, yields and map mods', cmd: 'regex-waystones' },
  { key: 'tablet', label: 'Tablets', art: '/regex-art/abyss.png', hint: 'Precursor tablets by type and mods', cmd: 'regex-tablets' },
  { key: 'relic', label: 'Relics', art: '/regex-art/relic.webp', hint: 'Trial of the Sekhemas relic mods', cmd: 'regex-relics' },
]
const TABLET_ART = { abyss: 'abyss.png', breach: 'breach.png', delirium: 'delirium.png', ritual: 'ritual.png', expedition: 'expedition.webp',
  irradiated: 'irradiated.webp', temple: 'temple.webp', overseer: 'overseer.webp' }

function Tile({ on, art, label, hint, onClick, cmd }) {
  return (
    <button type="button" className={`rx-tile ${on ? 'on' : ''}`} aria-pressed={on} data-cmd={cmd} onClick={onClick}>
      {art ? <img className="rx-tile-art" src={art} alt="" width={36} height={36} /> : <span className="rx-tile-art rx-tile-glyph" aria-hidden="true">{label.slice(0, 1)}</span>}
      <span className="rx-tile-text"><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
    </button>
  )
}
const RARITIES = [['normal', 'Normal'], ['magic', 'Magic'], ['rare', 'Rare']]
const YIELDS = [['itemRarity', 'Item rarity'], ['packSize', 'Pack size'], ['monsterRarity', 'Monster rarity'], ['monsterEffect', 'Monster effectiveness'], ['dropChance', 'Waystone drop chance']]
const CURRENCIES = [['exalted', 'Exalted'], ['divine', 'Divine']]
const MODES = [['any', 'Any'], ['all', 'All']]

export default function RegexView() {
  const [s, setS] = useState(null)
  const { save, arm } = useAutosave(async (next) => { await useStatus.getState().saveSettings({ regex_tools: next }) }, 800)
  useEffect(() => {
    // Saving is armed only once the stored blob is in hand: a failed load shows defaults but
    // must never write them over the user's saved selections.
    ensureSettings().then(x => { setS(merge(x.regex_tools)); arm() }).catch(() => { setS(merge(null)); toast('Could not load your saved settings', false) })
  }, [arm])

  const kind = s?.kind || 'waystone'
  const cfg = s?.[kind]
  const table = TABLES[kind]
  const text = useMemo(() => (cfg ? generate(kind, cfg, table) : ''), [kind, cfg, table])
  const want = useMemo(() => new Map((cfg?.want || []).map(w => [w.id, w.min])), [cfg?.want])
  const avoid = useMemo(() => new Set(cfg?.avoid || []), [cfg?.avoid])
  const must = useMemo(() => new Map((cfg?.must || []).map(w => [w.id, w.min])), [cfg?.must])
  // Each column hides the mods the other two hold, so a mod is only ever in one place.
  const hideFor = useMemo(() => {
    const ids = (...cols) => new Set(cols.flatMap(c => [...c.keys()]))
    return { want: ids(must, avoid), avoid: ids(must, want) }
  }, [must, want, avoid])
  const atlas = useMemo(() => annotate(kind, table.mods, modPriority), [kind, table])
  // Tablets: with one or more types picked, the lists hold only what can roll on those types
  // (their mechanic mods plus the common pool). Picks made earlier stay listed so they can be removed.
  const narrowed = kind === 'tablet' && cfg?.typeMods !== false
  const pool = useMemo(() => {
    if (!narrowed) return table.mods
    const keep = new Set([...must.keys(), ...want.keys(), ...avoid])
    return tabletPool(table.mods, cfg.type, table.kinds, keep)
  }, [narrowed, table, cfg?.type, must, want, avoid])

  // Copy on every change, but never on arrival: a clipboard write the user did not cause.
  const seen = useRef(null)
  useEffect(() => {
    if (!s) return
    if (seen.current === null) { seen.current = text; return }
    if (text !== seen.current) { seen.current = text; if (s.autoCopy && text) copyText(text, 'Regex', true) }
  }, [text, s])

  if (!s) return null

  const update = (fn) => { const n = fn(s); setS(n); save(n) }
  const patch = (p) => update(x => ({ ...x, [kind]: { ...x[kind], ...p } }))
  const sub = (key, p) => patch({ [key]: { ...cfg[key], ...p } })
  // A from/to pair: the moved end drags the other along, both stay inside [lo, hi], and the
  // range's other fields (a price's currency and toggles) stay put.
  const range = (key, side, v, lo, hi) => {
    const r = { ...cfg[key], [side]: v }
    if (side === 'min' && r.max < v) r.max = v
    if (side === 'max' && r.min > v) r.min = v
    patch({ [key]: { ...r, min: Math.max(lo, r.min), max: Math.min(hi, r.max) } })
  }
  const toggleWant = (id) => patch({ want: want.has(id) ? cfg.want.filter(w => w.id !== id) : [...cfg.want, { id, min: 0 }] })
  const setMin = (id, min) => patch({ want: cfg.want.map(w => (w.id === id ? { ...w, min } : w)) })
  const toggleMust = (id) => {
    if (must.has(id)) patch({ must: cfg.must.filter(w => w.id !== id) })
    else patch({
      must: [...cfg.must, { id, min: want.get(id) ?? 0 }],
      want: cfg.want.filter(w => w.id !== id),
      avoid: cfg.avoid.filter(w => w !== id),
    })
  }
  const setMustMin = (id, min) => patch({ must: cfg.must.map(w => (w.id === id ? { ...w, min } : w)) })
  const usePreset = (p) => { patch(applyPreset(cfg, p, table)); toast(`Preset: ${p.label}`) }
  const presets = PRESETS[kind] || []
  const toggleAvoid = (id) => patch({ avoid: avoid.has(id) ? cfg.avoid.filter(x => x !== id) : [...cfg.avoid, id] })

  const onTrade = () => {
    const ws = useWorkspace.getState()
    const r = ws.ingest({ source: 'regex', q: JSON.stringify(query(kind, cfg, table)), name: `${KIND_NAMES[kind]} search`, folder: null })
    if (r.result === 'dropped') { toast('Could not add the search', false); return }
    // The same query again: re-run it rather than remount the slug the site gave the old row
    // (a slug carries the league it was made in).
    if (r.result === 'dup' && r.id) ws.rerunFromItem(r.id)
    nav.openTrading('workspace')
  }

  const modeSeg = <Seg value={cfg.wantMode} options={MODES} onChange={v => patch({ wantMode: v })} />
  const price = (
    <details className="adv rx-section">
      <summary>Price</summary>
      <div className="rx-pair">
        <Num label="From" value={cfg.price.min} min={0} max={999} onChange={v => range('price', 'min', v, 0, 999)} />
        <Num label="To" value={cfg.price.max} min={0} max={999} onChange={v => range('price', 'max', v, 0, 999)} />
      </div>
      <div className="rx-toggles">
        <Seg value={cfg.price.currency} options={CURRENCIES} onChange={v => sub('price', { currency: v })} />
        <Toggle checked={cfg.price.on} onChange={v => sub('price', { on: v })} label="In the string" />
        <Toggle checked={cfg.price.trade} onChange={v => sub('price', { trade: v })} label="In the trade search" />
      </div>
    </details>
  )
  const rarity = cfg.rarity && (
    <section className="rx-section">
      <div className="settings-sub">Rarity</div>
      <div className="rx-toggles">
        {RARITIES.map(([k, label]) => <Toggle key={k} checked={cfg.rarity[k]} onChange={v => sub('rarity', { [k]: v })} label={label} />)}
      </div>
    </section>
  )
  const picked = kind === 'tablet' ? pickedKinds(cfg.type, table.kinds) : []
  const pickedNames = picked.map(k => table.kinds.find(x => x.key === k)?.label).join(', ')
  const round = <Toggle checked={cfg.round10} onChange={v => patch({ round10: v })} label="Round to tens" />

  return (
    <div className="regex">
      <div className="rx-tiles" role="group" aria-label="Item kind">
        {KIND_TILES.map(t => <Tile key={t.key} on={kind === t.key} art={t.art} label={t.label} hint={t.hint} cmd={t.cmd} onClick={() => update(x => ({ ...x, kind: t.key }))} />)}
      </div>
      <RegexResult
                   text={text} onCopy={() => copyText(text, 'Regex')} onReset={() => patch(structuredClone(defaults[kind]))} onTrade={onTrade}
                   autoCopy={s.autoCopy} onAutoCopy={v => update(x => ({ ...x, autoCopy: v }))}
                   append={cfg.append} onAppend={v => patch({ append: v })} />
      <div className="rx-body">
        <div className="rx-side rx-surface">
          {presets.some(p => !p.group) && (
            <section className="rx-section">
              <div className="settings-sub">Quick start</div>
              <div className="rx-presets">
                {presets.filter(p => !p.group).map(p => <button key={p.label} type="button" className="chip" title={p.hint} onClick={() => usePreset(p)}>{p.label}</button>)}
              </div>
            </section>
          )}
          {presets.some(p => p.group === 'trade') && (
            <details className="adv rx-section">
              <summary>Ready-made searches</summary>
              <div className="rx-presets col">
                {presets.filter(p => p.group === 'trade').map(p => <button key={p.label} type="button" className="chip" title={p.hint} onClick={() => usePreset(p)}>{p.label}</button>)}
              </div>
            </details>
          )}
          {kind === 'relic' ? (
            <section className="rx-section">
              <div className="settings-sub">Rolls</div>
              <div className="rx-toggles">{round}</div>
            </section>
          ) : kind === 'waystone' ? (
            <>
              <section className="rx-section">
                <div className="settings-sub">Tier</div>
                <div className="rx-pair">
                  <Num label="From" value={cfg.tier.min} min={1} max={16} onChange={v => range('tier', 'min', v, 1, 16)} />
                  <Num label="To" value={cfg.tier.max} min={1} max={16} onChange={v => range('tier', 'max', v, 1, 16)} />
                </div>
              </section>
              <section className="rx-section">
                <div className="settings-sub">Revives</div>
                <div className="rx-pair">
                  <Num label="From" value={cfg.revives.min} min={0} max={6} onChange={v => range('revives', 'min', v, 0, 6)} />
                  <Num label="To" value={cfg.revives.max} min={0} max={6} onChange={v => range('revives', 'max', v, 0, 6)} />
                </div>
              </section>
              {rarity}
              <section className="rx-section">
                <div className="settings-sub">State</div>
                <div className="rx-toggles grid">
                  <Toggle checked={cfg.state.corrupted} onChange={v => sub('state', { corrupted: v })} label="Corrupted" />
                  <Toggle checked={cfg.state.uncorrupted} onChange={v => sub('state', { uncorrupted: v })} label="Uncorrupted" />
                  <Toggle checked={cfg.state.delirious} onChange={v => sub('state', { delirious: v })} label="Delirious" />
                  {round}
                </div>
              </section>
              <section className="rx-section">
                <div className="settings-sub">Yield, at least %</div>
                <div className="rx-pair">
                  {YIELDS.map(([k, label]) => <Num key={k} label={label} value={cfg[k]} min={0} max={999} placeholder="any" onChange={v => patch({ [k]: v })} />)}
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="rx-section">
                <div className="settings-sub">Type</div>
                <div className="rx-tiles small">
                  <Tile on={!picked.length} label="All tablets" cmd="regex-tablet-all"
                        onClick={() => sub('type', Object.fromEntries(table.kinds.map(k => [k.key, false])))} />
                  {table.kinds.map(k => <Tile key={k.key} on={!!cfg.type[k.key]} art={TABLET_ART[k.key] ? `/regex-art/${TABLET_ART[k.key]}` : null} label={k.label} onClick={() => sub('type', { [k.key]: !cfg.type[k.key] })} />)}
                </div>
                <div className="rx-toggles rx-type-mods">
                  <Toggle checked={cfg.typeMods !== false} onChange={v => patch({ typeMods: v })} label="Only mods these types can roll" />
                </div>
                <p className="rx-note" aria-live="polite">
                  {!picked.length ? 'Every tablet mod is listed. Pick a type to see only what it can roll.'
                    : narrowed ? `${pool.length} of ${table.mods.length} mods: what ${pickedNames} can roll, plus anything already picked.`
                    : `All ${table.mods.length} mods are listed, including ones ${pickedNames} can't roll.`}
                </p>
              </section>
              {rarity}
              <section className="rx-section">
                <div className="settings-sub">Uses remaining, at least</div>
                <Num label="Uses" value={cfg.uses} min={0} max={18} placeholder="any" onChange={v => patch({ uses: v })} />
                <div className="rx-toggles">{round}</div>
              </section>
            </>
          )}
          {price}
        </div>
        <div className="rx-pickers">
          <ModPicker mods={pool} selected={must} onToggle={toggleMust} onMin={setMustMin} onStar={toggleMust} starred={must}
                     header="Must have (BIS)" cmd="regex-must" atlas={atlas} priorityDirection="benefit" favoritesOnly
                     title="Always required: every mod here must be on the item, whatever Include is set to" />
          <ModPicker mods={pool} selected={want} hide={hideFor.want} onToggle={toggleWant} onMin={setMin} onStar={toggleMust}
                     header="Include" cmd="regex-include" atlas={atlas} priorityDirection="benefit">{modeSeg}</ModPicker>
          <ModPicker mods={pool} selected={avoid} hide={hideFor.avoid} onToggle={toggleAvoid} onStar={toggleMust}
                     header="Exclude" atlas={atlas} priorityDirection="danger" />
        </div>
      </div>
    </div>
  )
}
