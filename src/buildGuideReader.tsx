import {useState} from 'react';
import type {ReactNode} from 'react';
import type {BuildGuide, RegexEntry} from '../shared/guide/schema';
import {displayZone} from './actOneRoute';
import {BuildLoadoutView} from './buildLoadout';
import {HintText} from './hintText';
import {UiIcon} from './ui/icons';

const actLabel = (id: string) => id.replace(/^act(\d+)/i, 'Act $1').replace(/^interlude(\d*)/i, 'Interlude $1').trim();
const levelRange = ({minLevel, maxLevel}: {minLevel?: number; maxLevel?: number}) =>
  minLevel != null && maxLevel != null ? `Lv ${minLevel}–${maxLevel}` :
    minLevel != null ? `Lv ${minLevel}+` : maxLevel != null ? `Through Lv ${maxLevel}` : '';

function Patterns({entries}: {entries: RegexEntry[]}) {
  return <dl className="build-patterns">{entries.map((entry, i) => <div key={i}>
    <dt>{[entry.label, entry.act && actLabel(entry.act), levelRange(entry)].filter(Boolean).join(' · ')}</dt>
    <dd><code>{entry.regex}</code></dd>
  </div>)}</dl>;
}

/** Mount long per-zone and gem tables only when the reader opens them. */
function Fold({title, children}: {title: string; children: () => ReactNode}) {
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{title}</summary>{open && children()}
  </details>;
}

function Progression({build}: {build: BuildGuide}) {
  const acts = Object.entries(build.acts ?? {}).sort(([a], [b]) => a.localeCompare(b, 'en', {numeric: true}));
  const [selected, setSelected] = useState(acts[0]?.[0]);
  const current = acts.find(([id]) => id === selected) ?? acts[0];
  const act = current?.[1];
  const zones = Object.entries(build.zones ?? {}).filter(([, z]) => z.notes?.length || z.gems?.length || z.regex?.length);
  const points = build.gemPlan?.points ?? [];
  return <div className="build-content">
    {act && <div>
      <label className="build-stage">Campaign stage <select value={current?.[0]} onChange={event => setSelected(event.target.value)}>
        {acts.map(([id]) => <option key={id} value={id}>{actLabel(id)}</option>)}
      </select></label>
      {act.summary && <p className="build-lead"><HintText text={act.summary}/></p>}
      {!!act.notes?.length && <ul className="build-notes">{act.notes.map((line, i) => <li key={i}><HintText text={line}/></li>)}</ul>}
      {act.tree && <p><b>Passive tree</b> <HintText text={act.tree}/></p>}
    </div>}
    {!!build.breakpoints?.length && <div><h3>Breakpoints</h3><ul className="build-notes">{build.breakpoints.map((point, i) =>
      <li key={i}><small>{[point.act && actLabel(point.act), levelRange(point)].filter(Boolean).join(' · ')} </small><HintText text={point.text}/></li>
    )}</ul></div>}
    {zones.length > 0 && <Fold title={`Zone notes (${zones.length})`}>{() => <dl className="zone-notes">{zones.map(([zone, notes]) => <div key={zone}>
      <dt>{displayZone(zone)}</dt>
      {notes.gems?.map((gem, i) => <dd key={'gem' + i}><b>Gem</b> <HintText text={gem}/></dd>)}
      {notes.notes?.map((line, i) => <dd key={i}><HintText text={line}/></dd>)}
      {!!notes.regex?.length && <dd><Patterns entries={notes.regex}/></dd>}
    </div>)}</dl>}</Fold>}
    {points.length > 0 && <Fold title={`Gem progression (${points.length} route points)`}>{() => <dl className="zone-notes">{points.map((point, i) => <div key={i}>
      <dt>{displayZone(point.zone)}{point.step && <small> · {point.step}</small>}</dt>
      {point.actions.map((action, j) => <dd key={j}><b>{action.remove ? 'Remove ' : action.from ? 'Move ' : ''}{action.gem}</b>{action.target && (action.remove ? ` from ${action.target}` : ` → ${action.target}`)}
        <small>{[action.source, action.kind, action.level != null && `Gem Lv ${action.level}`, levelRange(action), action.from && `from ${action.from}`, action.replace && `replaces ${action.replace}`].filter(Boolean).join(' · ')}</small></dd>)}
    </div>)}</dl>}</Fold>}
    {!!build.gemsByLevel?.length && <Fold title="Gems by level">{() => <dl className="zone-notes">{build.gemsByLevel?.map((entry, i) => <div key={i}>
      <dt>Level {entry.level}</dt><dd>{entry.gems.join(' · ')}</dd>
    </div>)}</dl>}</Fold>}
    {!!build.bosses?.length && <Fold title="Boss notes">{() => <dl className="zone-notes">{build.bosses?.map((boss, i) => <div key={i}>
      <dt>{boss.boss}{boss.zone && <small> · {displayZone(boss.zone)}</small>}</dt><dd><HintText text={boss.text}/></dd>
    </div>)}</dl>}</Fold>}
    {!!build.vendorChecks?.length && <Fold title="Vendor checks">{() => <dl className="zone-notes">{build.vendorChecks?.map(check => <div key={check.id}>
      <dt>{check.title}<small> · {actLabel(check.act)} · {displayZone(check.zone)} · {levelRange(check)}</small></dt>
      <dd>{check.detail}</dd>
    </div>)}</dl>}</Fold>}
    {!!build.vendorRegex?.length && <Fold title="Vendor regex">{() => <Patterns entries={build.vendorRegex!}/>}</Fold>}
  </div>;
}

export function BuildGuideReader({build, active, onActivate, onRemove, onExport}: {
  build: BuildGuide; active: boolean; onActivate: () => void; onRemove?: () => void; onExport: () => void;
}) {
  const hasLoadout = !!build.loadouts?.length;
  const hasProgression = !!(Object.keys(build.acts ?? {}).length || Object.keys(build.zones ?? {}).length ||
    build.breakpoints?.length || build.bosses?.length || build.vendorChecks?.length || build.vendorRegex?.length || build.gemPlan?.points.length || build.gemsByLevel?.length);
  const [view, setView] = useState<'loadout' | 'progression'>('loadout');
  const showLoadout = hasLoadout && (view === 'loadout' || !hasProgression);
  return <section className="build-detail" aria-label="Selected build">
    <div className="build-guide-head">
      <div className="build-tags">{[...new Set([build.className, build.ascendancy, build.patch && `Patch ${build.patch}`].filter(Boolean))].map(tag => <span key={tag}>{tag}</span>)}</div>
      <h2>{build.name}</h2>
      <p className="build-byline">{[build.author, build.origin === 'imported' ? 'Imported guide' : 'Built-in guide', build.updated].filter(Boolean).join(' · ')}</p>
      {build.summary && <p className="build-summary"><HintText text={build.summary}/></p>}
      <div className="guide-actions">
        <button type="button" className={active ? 'build-in-use' : 'primary'} disabled={active} onClick={onActivate}>
          {active && <UiIcon name="check" size={14}/>} {active ? 'In use for leveling' : 'Use for leveling'}
        </button>
        {build.source && /^https?:\/\//i.test(build.source) && <a className="link-btn" href={build.source} target="_blank" rel="noopener noreferrer">Source <UiIcon name="external" size={14}/></a>}
        <button type="button" onClick={onExport} title="Save this build as an editable JSON pack">Export</button>
        {onRemove && <button type="button" className="danger" onClick={onRemove}>Remove</button>}
      </div>
    </div>
    {(hasLoadout || hasProgression) && <div className="build-guide-body">
      {hasLoadout && hasProgression && <div className="build-guide-nav" role="group" aria-label="Guide sections">
        <button type="button" aria-pressed={showLoadout} onClick={() => setView('loadout')}>Skills &amp; gear</button>
        <button type="button" aria-pressed={!showLoadout} onClick={() => setView('progression')}>Progression &amp; notes</button>
      </div>}
      {showLoadout ? <BuildLoadoutView loadouts={build.loadouts!}/> : <Progression build={build}/>}
    </div>}
  </section>;
}
