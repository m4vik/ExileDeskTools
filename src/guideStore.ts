import {useEffect, useState} from 'react';
import {starterOfBuild} from '../shared/characterHelp';
import {builtinBuilds} from '../shared/guide/builtinBuilds';
import {importBuild} from '../shared/guide/importers';
import {applyGeneric, readPack, type GenericZonePatch, type GuidePack, type PackRoute} from '../shared/guide/pack';
import type {BuildGuide, EntityCatalog, GenericRoute} from '../shared/guide/schema';
import {broadcast, call, isTauri, read, subscribe, write} from './native';

/** Storage keys shared by the main window and the helper bars. */
export const GUIDE_KEYS = {
  activeBuild: 'guide-active-build',
  importedBuilds: 'guide-builds',
  settings: 'guide-settings',
  zonePin: 'guide-zone-pin',
  /** Packs imported on the Builds tab (their builds live in importedBuilds, tagged with `pack`). */
  packs: 'guide-packs',
  /** Pack keys whose generic hints and entities are switched off. */
  packsOff: 'guide-packs-off',
} as const;
export const GUIDE_EVENT = 'guide-changed';

export type PreviewModifier = 'shift' | 'ctrl' | 'alt';
export type GuideSettings = {
  /** Key held while hovering a highlighted word to see its picture. */
  previewModifier: PreviewModifier;
  /** Bars react to the mouse (tooltips, buttons) but never take the keyboard; click-through ignores the mouse. */
  barInput: 'interactive' | 'click-through';
  /** Hints of the active build in the bars. */
  showBuildLayer: boolean;
};
export const DEFAULT_GUIDE_SETTINGS: GuideSettings = {previewModifier: 'shift', barInput: 'interactive', showBuildLayer: true};

/** A manual zone pick in the bars. It lasts until Client.txt reports the next zone change. */
export type ZonePin = {zone: string; observed: string};

type GuideData = {route: GenericRoute | null; entities: EntityCatalog; timerRoutes?: (PackRoute & {pack: string; key: string})[]};

let dataPromise: Promise<GuideData> | null = null;
/** Guide data is bundled as separate chunks and loaded once per window, on first use. */
export function loadGuideData(): Promise<GuideData> {
  dataPromise ??= Promise.all([
    import('../shared/guideData/genericRoute.json').then(m => m.default as unknown as GenericRoute).catch(() => null),
    import('../shared/guideData/entities.json').then(m => m.default as unknown as EntityCatalog).catch(() => ({})),
  ]).then(([route, entities]) => ({route, entities}));
  return dataPromise;
}

/** The built-in route and entities with the enabled packs' generic hints and entities merged in. */
export async function loadMergedGuideData(): Promise<GuideData> {
  const [base, packs] = await Promise.all([loadGuideData(), loadPacks().catch(() => [] as LoadedPack[])]);
  const on = packs.filter(pack => pack.enabled);
  const patches = on.flatMap(pack => pack.generic);
  const entities = on.reduce<EntityCatalog>((all, pack) => ({...all, ...pack.entities}), base.entities);
  const timerRoutes = on.flatMap(pack => (pack.routes ?? []).map(route => ({...route, pack: pack.name, key: JSON.stringify([pack.key, route.name])})));
  return {timerRoutes, route: base.route && patches.length ? applyGeneric(base.route, patches) : base.route, entities};
}

/** Guide data for the bars and tabs; merged again whenever packs change (`guide-changed`). */
export function useGuideData(): GuideData | null {
  const [data, setData] = useState<GuideData | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => loadMergedGuideData().then(value => {if (live) setData(value);}).catch(() => {});
    const sub = subscribe(GUIDE_EVENT, () => void load());
    void load();
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  return data;
}

/** A pack as the app keeps it. `key` is the pack id, or `folder:<file>` for a file in the packs folder. */
export type StoredPack = {
  key: string;
  id: string;
  name: string;
  author?: string;
  version?: string;
  patch?: string;
  source?: string;
  description?: string;
  origin: 'import' | 'folder';
  /** File name in the packs folder (origin folder). */
  file?: string;
  importedAt?: string;
  generic: GenericZonePatch[];
  routes?: PackRoute[];
  entities?: EntityCatalog;
  buildIds: string[];
};
export type LoadedPack = StoredPack & {enabled: boolean; builds: BuildGuide[]; error?: string};

type FolderFile = {name: string; text: string; modified: number};
type FolderListing = {dir: string; files: FolderFile[]; skipped: string[]};

let folderCache: {signature: string; dir: string; packs: LoadedPack[]} | null = null;

function packMeta(pack: GuidePack) {
  const {id, name, author, version, patch, source, description, routes} = pack;
  return {id, name, author, version, patch, source, description, routes};
}

/** Packs dropped into `<app data>\packs` by hand or by the MCP server (mcp/server.ts). Desktop only. */
export async function readPackFolder(): Promise<{dir: string; packs: LoadedPack[]; skipped: string[]}> {
  if (!isTauri()) return {dir: '', packs: [], skipped: []};
  const listing = await call<FolderListing>('guide_packs_list').catch(() => null);
  if (!listing) return {dir: '', packs: [], skipped: []};
  const signature = listing.files.map(f => `${f.name}:${f.modified}:${f.text.length}`).join('|');
  if (folderCache?.signature !== signature) {
    folderCache = {signature, dir: listing.dir, packs: listing.files.map((file): LoadedPack => {
      const key = 'folder:' + file.name;
      const result = readPack(file.text, file.name);
      if (!result.ok) {
        return {key, id: file.name, name: file.name, origin: 'folder', file: file.name, generic: [], buildIds: [], builds: [], enabled: false,
          error: result.errors.slice(0, 3).map(e => `${e.path} ${e.message}`).join(' ')};
      }
      const builds = (result.pack.builds ?? []).map(build => ({...build, pack: key, origin: 'imported' as const}));
      return {...packMeta(result.pack), key, origin: 'folder', file: file.name, generic: result.pack.generic?.zones ?? [],
        entities: result.pack.entities, buildIds: builds.map(b => b.id), builds, enabled: true};
    })};
  }
  return {dir: listing.dir, packs: folderCache.packs, skipped: listing.skipped};
}

/** Imported and folder packs, with their on/off state. */
export async function loadPacks(): Promise<LoadedPack[]> {
  const [stored, off, folder, imported] = await Promise.all([
    read<StoredPack[]>(GUIDE_KEYS.packs, []).catch(() => [] as StoredPack[]),
    read<string[]>(GUIDE_KEYS.packsOff, []).catch(() => [] as string[]),
    readPackFolder().catch(() => ({packs: [] as LoadedPack[]})),
    read<BuildGuide[]>(GUIDE_KEYS.importedBuilds, []).catch(() => [] as BuildGuide[]),
  ]);
  const own = (Array.isArray(stored) ? stored : []).filter(p => p && typeof p.key === 'string').map((pack): LoadedPack => ({
    ...pack, generic: pack.generic ?? [], enabled: !off.includes(pack.key), builds: imported.filter(b => b?.pack === pack.key),
  }));
  return [...own, ...folder.packs.map(pack => ({...pack, enabled: pack.enabled && !off.includes(pack.key)}))];
}

/** Stores an imported pack: a pack with the same id is replaced together with its builds. */
export async function savePack(pack: GuidePack): Promise<StoredPack> {
  const [stored, imported] = await Promise.all([
    read<StoredPack[]>(GUIDE_KEYS.packs, []).catch(() => [] as StoredPack[]),
    read<BuildGuide[]>(GUIDE_KEYS.importedBuilds, []).catch(() => [] as BuildGuide[]),
  ]);
  const key = pack.id;
  const builds = (pack.builds ?? []).map(build => ({...build, pack: key, origin: 'imported' as const}));
  const ids = new Set(builds.map(b => b.id));
  const entry: StoredPack = {...packMeta(pack), key, origin: 'import', importedAt: new Date().toISOString(),
    generic: pack.generic?.zones ?? [], entities: pack.entities, buildIds: [...ids]};
  await write(GUIDE_KEYS.packs, [...stored.filter(p => p.key !== key), entry]);
  await write(GUIDE_KEYS.importedBuilds, [...imported.filter(b => b.pack !== key && !ids.has(b.id)), ...builds]);
  await broadcast(GUIDE_EVENT);
  return entry;
}

/** Removes a pack and the builds it brought; a folder pack's file is deleted. */
export async function removePack(pack: LoadedPack) {
  if (pack.origin === 'folder' && pack.file) {
    await call('guide_packs_delete', {name: pack.file});
    folderCache = null;
  } else {
    const [stored, imported] = await Promise.all([
      read<StoredPack[]>(GUIDE_KEYS.packs, []).catch(() => [] as StoredPack[]),
      read<BuildGuide[]>(GUIDE_KEYS.importedBuilds, []).catch(() => [] as BuildGuide[]),
    ]);
    await write(GUIDE_KEYS.packs, stored.filter(p => p.key !== pack.key));
    await write(GUIDE_KEYS.importedBuilds, imported.filter(b => b.pack !== pack.key));
  }
  const active = await read<string | null>(GUIDE_KEYS.activeBuild, null).catch(() => null);
  if (active && pack.buildIds.includes(active)) await write(GUIDE_KEYS.activeBuild, null);
  await broadcast(GUIDE_EVENT);
}

/** Switches a pack's generic hints and entities on or off; its builds stay pickable. */
export async function setPackEnabled(key: string, enabled: boolean) {
  const off = await read<string[]>(GUIDE_KEYS.packsOff, []).catch(() => [] as string[]);
  await write(GUIDE_KEYS.packsOff, enabled ? off.filter(k => k !== key) : [...new Set([...off, key])]);
  await broadcast(GUIDE_EVENT);
}

/** Calls `handler` on every `guide-changed`; returns the unsubscribe. */
export function subscribeGuide(handler: () => void): () => void {
  const sub = subscribe(GUIDE_EVENT, handler);
  return () => void sub.then(stop => stop());
}

/** Re-reads the packs folder and tells every window when something there changed. */
export async function rescanPackFolder(): Promise<boolean> {
  const before = folderCache?.signature;
  await readPackFolder();
  const changed = before !== folderCache?.signature;
  if (changed) await broadcast(GUIDE_EVENT);
  return changed;
}

const BUILTIN = builtinBuilds();

/** CobraWeed's per-zone build guides (Exile-UI format), converted once per window on first use. */
const GUIDE_FILES: {file: string; load: () => Promise<{default: unknown}>; name: string; id?: string; author?: string; source?: string; patch?: string}[] = [
  {file: 'Campaign Guide Monk Build.json', name: 'Glacial Cascade Monk · zone guide', load: () => import('../shared/guideData/builds/cobraweed-monk.json')},
  {file: 'Campaign Guide Ice Shot Build.json', name: 'Ice Shot Deadeye · zone guide', load: () => import('../shared/guideData/builds/cobraweed-ice-shot.json')},
  {file: 'pohx-permafrost-witchhunter.json', id: 'builtin:pohx-permafrost-witchhunter', name: "Pohx's Permafrost SSF Witchhunter / Shatter Tactician",
    author: 'Pohx', source: 'https://mobalytics.gg/poe-2/builds/pohx-shatter-tactician', patch: '0.5.5',
    load: () => import('../shared/guideData/builds/pohx-permafrost-witchhunter.json')},
];
let guideBuilds: Promise<BuildGuide[]> | null = null;
function loadGuideBuilds(): Promise<BuildGuide[]> {
  guideBuilds ??= Promise.all(GUIDE_FILES.map(async entry => {
    const result = importBuild(JSON.stringify((await entry.load()).default), entry.file);
    if (!result.ok) return null;
    const id = entry.id ?? 'builtin:cobraweed-' + result.build.id.replace(/^import:/, '');
    return {...result.build, id, name: entry.name, origin: 'builtin' as const, author: entry.author ?? 'CobraWeed', patch: entry.patch ?? '0.5',
      source: entry.source ?? 'https://github.com/CobraWeed/POE2LevelingGuides'};
  })).then(list => list.filter((b): b is NonNullable<typeof b> => b !== null)).catch(() => []);
  return guideBuilds;
}

export async function loadBuilds(): Promise<BuildGuide[]> {
  const [imported, guides, folder] = await Promise.all([
    read<BuildGuide[]>(GUIDE_KEYS.importedBuilds, []).catch(() => [] as BuildGuide[]),
    loadGuideBuilds(),
    readPackFolder().catch(() => ({packs: [] as LoadedPack[]})),
  ]);
  // A build from the packs folder wins over a stored one with the same id (the file is the newer edit).
  const fromFolder = folder.packs.flatMap(pack => pack.builds);
  const folderIds = new Set(fromFolder.map(b => b.id));
  const own = imported.filter(b => b && typeof b.id === 'string' && !folderIds.has(b.id)).map(b => ({...b, origin: 'imported' as const}));
  return [...BUILTIN, ...guides, ...own, ...fromFolder];
}

export async function saveImportedBuilds(builds: BuildGuide[]) {
  // Folder builds are read from their files, never stored.
  await write(GUIDE_KEYS.importedBuilds, builds.filter(b => b.origin !== 'builtin' && !b.pack?.startsWith('folder:')));
  await broadcast(GUIDE_EVENT);
}

export async function setActiveBuild(id: string | null) {
  await write(GUIDE_KEYS.activeBuild, id);
  await broadcast(GUIDE_EVENT);
}

export async function saveGuideSettings(settings: GuideSettings) {
  await write(GUIDE_KEYS.settings, settings);
  await broadcast(GUIDE_EVENT);
}

export type GuideState = {
  builds: BuildGuide[];
  /** The build chosen on the Builds tab, else the starter picked on the route, else none (generic only). */
  active: BuildGuide | null;
  /** True when `active` came from an explicit pick on the Builds tab. */
  explicit: boolean;
  settings: GuideSettings;
};

/** Builds, the active build and guide settings, kept in sync across windows. */
/** True when a starter build is picked on the Builds tab: only then its tips and gems show. */
export const starterPicked = (guide: GuideState) => guide.explicit && !!guide.active && starterOfBuild(guide.active.id) !== undefined;

export function useGuideState(): GuideState {
  const [state, setState] = useState<{builds: BuildGuide[]; activeId: string | null; settings: GuideSettings}>({
    builds: BUILTIN, activeId: null, settings: DEFAULT_GUIDE_SETTINGS,
  });
  useEffect(() => {
    let live = true;
    const load = () => Promise.all([
      loadBuilds(),
      read<string | null>(GUIDE_KEYS.activeBuild, null).catch(() => null),
      read<Partial<GuideSettings>>(GUIDE_KEYS.settings, {}).catch(() => ({})),
    ]).then(([builds, activeId, settings]) => {
      if (live) setState({builds, activeId, settings: {...DEFAULT_GUIDE_SETTINGS, ...settings}});
    });
    const sub = subscribe(GUIDE_EVENT, () => void load());
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  const picked = state.activeId ? state.builds.find(b => b.id === state.activeId) ?? null : null;
  return {builds: state.builds, active: picked, explicit: !!picked, settings: state.settings};
}
