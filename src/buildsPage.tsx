import {useCallback, useEffect, useState} from 'react';
import {examplePack, fullTemplate, genericToPatches, makePack, readPack, type PackIssue} from '../shared/guide/pack';
import {aiPrompt} from '../shared/guide/packGuidelines';
import type {BuildGuide} from '../shared/guide/schema';
import {BuildGuideReader} from './buildGuideReader';
import {FULL_CAMPAIGN_STEPS} from './campaignPresets';
import {
  loadGuideData, loadPacks, removePack, rescanPackFolder, saveImportedBuilds, savePack, setActiveBuild, setPackEnabled,
  subscribeGuide, useGuideData, useGuideState, type LoadedPack,
} from './guideStore';
import {HintTooltipLayer} from './hintText';
import {call, isTauri} from './native';
import {Help} from './ui/components';
import {UiIcon} from './ui/icons';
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
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [issues, setIssues] = useState<{errors: PackIssue[]; warnings: PackIssue[]}>({errors: [], warnings: []});
  const [paste, setPaste] = useState('');
  const [packs, setPacks] = useState<LoadedPack[]>([]);
  const shown = state.builds.find(b => b.id === (selected ?? state.active?.id)) ?? state.builds[0];

  const query = search.trim().toLowerCase();
  const matches = state.builds.filter(build => [build.name, build.className, build.ascendancy, build.author]
    .some(field => field?.toLowerCase().includes(query)));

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
    const result = readPack(text, fileName, {route: base.route, steps: FULL_CAMPAIGN_STEPS});
    if (!result.ok) {
      setIssues({errors: result.errors, warnings: result.warnings});
      setMessage('Not imported: fix the problems below and import again.');
      return;
    }
    const pack = result.pack;
    await savePack(pack);
    if (pack.builds?.[0]) {
      setSearch('');
      setSelected(pack.builds[0].id);
    }
    setPaste('');
    setIssues({errors: [], warnings: result.warnings});
    const parts = [pack.builds?.length && `${pack.builds.length} build${pack.builds.length > 1 ? 's' : ''}`,
      pack.routes?.length && `${pack.routes.length} campaign route${pack.routes.length === 1 ? '' : 's'}`,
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
      routes: own.filter(p => p.enabled).flatMap(p => p.routes ?? []),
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
    await navigator.clipboard.writeText(aiPrompt(base.route, examplePack(base.route.patch), undefined, FULL_CAMPAIGN_STEPS));
    setMessage('AI prompt copied. Paste it with the build link, leveling variants or PoB export. Import the JSON it returns here.');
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
    <div className="build-workbench">
      <section className="build-library" aria-label="Build library">
        <div className="ui-card-head"><h2>Build library</h2><small>{matches.length} / {state.builds.length}</small></div>
        <label className="build-search"><UiIcon name="search"/><input type="search" aria-label="Search builds" placeholder="Build, class or author" value={search} onChange={event => setSearch(event.target.value)}/></label>
        <ul className="build-catalog" aria-label="Build guides">
          {matches.map(build => <li key={build.id}>
            <button type="button" className="build-card" aria-pressed={shown?.id === build.id} onClick={() => setSelected(build.id)}>
              <span className="build-card-class">{build.className || build.ascendancy || 'Custom build'}
                {state.active?.id === build.id && <span className="build-active"><UiIcon name="check" size={12}/> In use</span>}
              </span>
              <strong>{build.name}</strong>
              <small>{[build.author, build.patch && `Patch ${build.patch}`, build.origin === 'imported' && 'Imported'].filter(Boolean).join(' · ')}</small>
            </button>
          </li>)}
        </ul>
        {!matches.length && <p className="muted">No matching builds. <button onClick={() => setSearch('')}>Clear search</button></p>}
        <div className="build-library-foot">
          <button type="button" aria-pressed={!state.explicit} onClick={() => void setActiveBuild(null)} title="Show only the generic campaign hints in the HUD">Generic only</button>
          <small>{state.active ? `Campaign HUD · ${state.active.name}` : 'Campaign HUD · Generic route'}</small>
        </div>
      </section>
      {shown && <HintTooltipLayer entities={data?.entities ?? {}} modifier={state.settings.previewModifier}>
        <BuildGuideReader key={shown.id} build={shown} active={state.active?.id === shown.id}
          onActivate={() => void setActiveBuild(shown.id)} onExport={() => void exportBuild(shown)}
          onRemove={shown.origin === 'imported' && !shown.pack?.startsWith('folder:') ? () => void remove(shown) : undefined}/>
      </HintTooltipLayer>}
    </div>

    <div className="build-pack-workbench">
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
      <div className="ui-row builds-paste-actions"><button className={paste.trim() ? 'primary' : ''} disabled={!paste.trim()} onClick={() => void addFile(paste).catch(error => setMessage(String(error)))}>Import pasted JSON</button></div>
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
              !!pack.routes?.length && `${pack.routes.length} campaign route${pack.routes.length === 1 ? '' : 's'}`,
              pack.generic.length > 0 && `${pack.generic.length} zone hints`,
              pack.builds.length > 0 && `${pack.builds.length} build${pack.builds.length > 1 ? 's' : ''}`,
            ].filter(Boolean).join(' · ')}</small>
          </div>
          {!pack.error && (pack.generic.length > 0 || !!pack.routes?.length || Object.keys(pack.entities ?? {}).length > 0) &&
            <button aria-pressed={pack.enabled} onClick={() => void setPackEnabled(pack.key, !pack.enabled)} title="Show this pack's campaign hints in the bars">
              {pack.enabled ? 'Hints on' : 'Hints off'}</button>}
          <button className="danger" onClick={() => void removePack(pack).catch(e => setMessage(String(e)))}
            title={pack.origin === 'folder' ? 'Deletes the file from the packs folder' : 'Removes the pack and its builds'}>Remove</button>
        </li>)}</ul>}
    </section>

    </div>
  </div>;
}
