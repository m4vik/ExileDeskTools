import {useCallback, useEffect, useState} from 'react';
import {examplePack, fullTemplate, genericToPatches, makePack, readPack, type PackIssue} from '../shared/guide/pack';
import {aiPrompt} from '../shared/guide/packGuidelines';
import type {BuildGuide} from '../shared/guide/schema';
import {displayZone} from './actOneRoute';
import {BuildLoadoutView} from './buildLoadout';
import {
  loadGuideData, loadPacks, removePack, rescanPackFolder, saveImportedBuilds, savePack, setActiveBuild, setPackEnabled,
  subscribeGuide, useGuideData, useGuideState, type LoadedPack,
} from './guideStore';
import {HintText, HintTooltipLayer} from './hintText';
import {call, isTauri} from './native';
import {Help} from './ui/components';
import './buildsPage.css';

function download(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const fileSlug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'pack';

/**
 * Builds tab: pick the build whose notes are mixed into the bars, import packs / builds (Exile Desk pack
 * or build files, Exile-UI / CobraWeed guides), manage imported packs, export, and get the template and
 * the AI prompt for writing a pack (shared/guide/pack.ts, docs/PACK-AUTHORING.md).
 */
export function BuildsPage() {
  const state = useGuideState();
  const data = useGuideData();
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [issues, setIssues] = useState<{errors: PackIssue[]; warnings: PackIssue[]}>({errors: [], warnings: []});
  const [paste, setPaste] = useState('');
  const [packs, setPacks] = useState<LoadedPack[]>([]);
  const shown = state.builds.find(b => b.id === (selected ?? state.active?.id)) ?? state.builds[0];

  const refreshPacks = useCallback(() => void loadPacks().then(setPacks).catch(() => {}), []);
  useEffect(() => {
    refreshPacks();
    const stop = subscribeGuide(refreshPacks);
    // Files the MCP server or the user drop into the packs folder show up when the tab is opened or focused.
    const rescan = () => void rescanPackFolder().catch(() => {});
    rescan();
    window.addEventListener('focus', rescan);
    return () => {stop(); window.removeEventListener('focus', rescan);};
  }, [refreshPacks]);

  async function addFile(text: string, fileName?: string) {
    const base = await loadGuideData();
    const result = readPack(text, fileName, {route: base.route});
    if (!result.ok) {
      setIssues({errors: result.errors, warnings: result.warnings});
      setMessage('Not imported: fix the problems below and import again.');
      return;
    }
    const pack = result.pack;
    await savePack(pack);
    if (pack.builds?.[0]) setSelected(pack.builds[0].id);
    setPaste('');
    setIssues({errors: [], warnings: result.warnings});
    const parts = [pack.builds?.length && `${pack.builds.length} build${pack.builds.length > 1 ? 's' : ''}`,
      pack.generic?.zones.length && `hints for ${pack.generic.zones.length} zone${pack.generic.zones.length > 1 ? 's' : ''}`,
      pack.entities && `${Object.keys(pack.entities).length} tooltips`].filter(Boolean);
    setMessage(`Imported “${pack.name}”: ${parts.join(', ')}.`);
  }

  async function exportBuild(build: BuildGuide) {
    download(`${fileSlug(build.name)}.json`, makePack({id: fileSlug(build.name), name: build.name, author: build.author, patch: build.patch, source: build.source}, {builds: [build]}));
  }

  async function exportGeneric() {
    if (!data?.route) return;
    download('exile-desk-generic-hints.json', makePack({id: 'generic-hints', name: 'Generic campaign hints', patch: data.route.patch,
      description: 'Every zone of the route as you see it now (built-in + enabled packs). Edit, keep "mode": "replace", import back.'}, {generic: genericToPatches(data.route)}));
  }

  async function exportAll() {
    const own = packs.filter(p => p.origin === 'import');
    download('exile-desk-my-packs.json', makePack({id: 'my-hints-and-builds', name: 'My hints and builds'}, {
      generic: own.filter(p => p.enabled).flatMap(p => p.generic),
      builds: state.builds.filter(b => b.origin === 'imported' && !b.pack?.startsWith('folder:')),
      entities: Object.assign({}, ...own.filter(p => p.enabled).map(p => p.entities ?? {})),
    }));
  }

  async function downloadTemplate() {
    const base = await loadGuideData();
    if (base.route) download('exile-desk-pack-template.json', fullTemplate(base.route));
  }

  async function copyPrompt() {
    const base = await loadGuideData();
    if (!base.route) return;
    // The full generic list is large; the prompt carries a small example, the zone list covers the rest.
    await navigator.clipboard.writeText(aiPrompt(base.route, examplePack(base.route.patch)));
    setMessage('AI prompt copied: paste it into ChatGPT / Claude, then paste the build (mobalytics page text or PoB export). Import the JSON it returns here.');
  }

  async function openFolder() {
    try {setMessage(`Packs folder: ${await call<string>('guide_packs_open')}`);} catch (e) {setMessage(String(e));}
  }

  async function remove(build: BuildGuide) {
    await saveImportedBuilds(state.builds.filter(b => b.origin === 'imported' && b.id !== build.id));
    if (state.explicit && state.active?.id === build.id) await setActiveBuild(null);
    setSelected(null);
  }

  return <div className="builds">
    <section>
      <div className="ui-card-head"><h2 className="ui-row">Active build <Help><p>The active build adds its gems, regex, breakpoints and notes to the info bars, under the generic route.</p><p>Without a pick, the bars show the campaign hints only: no starter gems or tips.</p></Help></h2>
        <button aria-pressed={!state.explicit} onClick={() => void setActiveBuild(null)} title="Bars show the campaign hints only: no starter gems or tips">Generic only</button>
      </div>
      <ul className="build-list">
        {state.builds.map(build => {
          const active = state.active?.id === build.id;
          return <li key={build.id} className={(build.id === shown?.id ? 'on ' : '') + (active ? 'active' : '')}>
            <button type="button" className="build-pick" onClick={() => setSelected(build.id)}>
              <b>{build.name}</b>
              <small>{[build.ascendancy ?? build.className, build.author, build.patch && `patch ${build.patch}`, build.origin === 'imported' ? 'imported' : 'built-in'].filter(Boolean).join(' · ')}</small>
            </button>
            {active ? <span className="ui-badge ui-badge-accent">{state.explicit ? 'Active' : 'From route'}</span>
              : <button type="button" onClick={() => void setActiveBuild(build.id)}>Use</button>}
          </li>;
        })}
      </ul>
    </section>

    <section>
      <h2 className="ui-row">Import a pack or build <Help>
        <p>A pack (<code>exile-desk-pack/1</code>) carries campaign hints for every build and/or whole builds. Exile Desk build files, Exile-UI leveling guides and CobraWeed build guides import too.</p>
        <p>Importing a pack with the same id again replaces it. Packs dropped into the packs folder (or added by an AI over MCP) load by themselves.</p>
      </Help></h2>
      <div className="ui-row">
        <label className="file">Open a JSON file<input type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void file.text().then(text => addFile(text, file.name)).catch(err => setMessage(String(err)));
        }}/></label>
      </div>
      <textarea rows={3} placeholder="…or paste the pack / build JSON here" value={paste} onChange={e => setPaste(e.target.value)}/>
      <div className="ui-row builds-paste-actions"><button className={paste.trim() ? 'primary' : ''} disabled={!paste.trim()} onClick={() => void addFile(paste)}>Import pasted JSON</button></div>
      {message && <p className="ui-notice" role="status">{message}</p>}
      {issues.errors.length > 0 && <ul className="pack-issues errors">{issues.errors.slice(0, 20).map((issue, i) => <li key={i}><code>{issue.path}</code> {issue.message}</li>)}</ul>}
      {issues.warnings.length > 0 && <details className="pack-issues warnings">
        <summary>{issues.warnings.length} warning{issues.warnings.length > 1 ? 's' : ''}</summary>
        <ul>{issues.warnings.slice(0, 40).map((issue, i) => <li key={i}><code>{issue.path}</code> {issue.message}</li>)}</ul>
      </details>}
    </section>

    <section>
      <div className="ui-card-head"><h2 className="ui-row">Packs <Help>
        <p>Generic hints from a pack are added to the built-in route in every zone they name; switch a pack off to hide them. Its builds stay in the list above.</p>
        <p>Make your own: download the template (every zone's current hints plus an example build), or copy the AI prompt and give an AI your build.</p>
      </Help></h2>
        <div className="ui-row pack-tools">
          <button onClick={() => void downloadTemplate()} title="Every generic zone of the route plus an example build">Download template</button>
          <button onClick={() => void copyPrompt()} title="Rules, zone list and an example, for ChatGPT / Claude">Copy AI prompt</button>
          <button onClick={() => void exportGeneric()} disabled={!data?.route} title="The campaign hints you see now, as an editable pack">Export generic hints</button>
          <button onClick={() => void exportAll()} title="Your imported packs and builds in one file">Export all mine</button>
          {isTauri() && <button onClick={() => void openFolder()} title="Files here load as packs (the MCP server writes here too)">Packs folder</button>}
        </div>
      </div>
      {packs.length === 0 ? <p className="muted">No packs yet. Built-in hints and builds are always on.</p>
        : <ul className="build-list pack-list">{packs.map(pack => <li key={pack.key}>
          <div className="build-pick">
            <b>{pack.name}</b>
            <small>{pack.error ? <span className="pack-error">{pack.error}</span> : [
              pack.origin === 'folder' ? `folder · ${pack.file}` : 'imported',
              pack.author, pack.version && `v${pack.version}`, pack.patch && `patch ${pack.patch}`,
              pack.generic.length > 0 && `${pack.generic.length} zone hints`,
              pack.builds.length > 0 && `${pack.builds.length} build${pack.builds.length > 1 ? 's' : ''}`,
            ].filter(Boolean).join(' · ')}</small>
          </div>
          {!pack.error && (pack.generic.length > 0 || Object.keys(pack.entities ?? {}).length > 0) &&
            <button aria-pressed={pack.enabled} onClick={() => void setPackEnabled(pack.key, !pack.enabled)} title="Show this pack's campaign hints in the bars">
              {pack.enabled ? 'Hints on' : 'Hints off'}</button>}
          <button className="danger" onClick={() => void removePack(pack).catch(e => setMessage(String(e)))}
            title={pack.origin === 'folder' ? 'Deletes the file from the packs folder' : 'Removes the pack and its builds'}>Remove</button>
        </li>)}</ul>}
    </section>

    {shown && <HintTooltipLayer entities={data?.entities ?? {}} modifier={state.settings.previewModifier}>
      <BuildDetail build={shown} onExport={() => void exportBuild(shown)}
        onRemove={shown.origin === 'imported' && !shown.pack?.startsWith('folder:') ? () => void remove(shown) : undefined}/>
    </HintTooltipLayer>}
  </div>;
}

function BuildDetail({build, onRemove, onExport}: {build: BuildGuide; onRemove?: () => void; onExport: () => void}) {
  const acts = Object.entries(build.acts ?? {});
  const zones = Object.entries(build.zones ?? {}).filter(([, z]) => (z.notes?.length ?? 0) + (z.gems?.length ?? 0) + (z.regex?.length ?? 0) > 0);
  return <section className="build-detail">
    <div className="ui-card-head"><h2>{build.name}</h2>
      <div className="ui-row">
        {build.source?.startsWith('http') && <a href={build.source} target="_blank" rel="noreferrer">Source ↗</a>}
        <button onClick={onExport} title="Save this build as a pack file: share it, or edit it and import it back">Export</button>
        {onRemove && <button className="danger" onClick={onRemove}>Remove</button>}
      </div>
    </div>
    {build.summary && <p>{build.summary}</p>}
    {build.loadouts && <BuildLoadoutView loadouts={build.loadouts}/>}
    {acts.map(([act, notes]) => <details key={act} open={acts.length <= 2}>
      <summary>{act.replace(/^act(\d)/, 'Act $1').replace(/^interlude/, 'Interlude ')}{notes.summary ? ` — ${notes.summary}` : ''}</summary>
      <ul>{notes.notes?.map((line, i) => <li key={i}><HintText text={line}/></li>)}</ul>
      {notes.tree && <p className="muted">Tree: {notes.tree}</p>}
    </details>)}
    {(build.vendorRegex?.length ?? 0) > 0 && <><h3>Vendor regex</h3><ul>{build.vendorRegex!.map((r, i) => <li key={i}><b>{r.label}</b> <code>{r.regex}</code></li>)}</ul></>}
    {zones.length > 0 && <details open={!acts.length}>
      <summary>Zone notes ({zones.length} zones)</summary>
      <dl className="zone-notes">{zones.map(([zone, z]) => <div key={zone}>
        <dt>{displayZone(zone)}</dt>
        {[...(z.gems ?? []).map(g => '◇ ' + g), ...(z.notes ?? [])].map((line, i) => <dd key={i}><HintText text={line}/></dd>)}
      </div>)}</dl>
    </details>}
  </section>;
}

