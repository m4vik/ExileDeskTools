/**
 * Live Search imports for ExileDesk Trade, made by an AI client and checked before they reach the user.
 *
 * - `find_trade_entries` looks up what the trade site knows: unique names with their bases, base
 *   types, stat filter ids (including option stats such as "Passives in Radius of Chaos Inoculation…"),
 *   item categories and filter options. The model builds queries from these, not from memory.
 * - `build_search_import` checks every search (names, bases, stat ids, filter ids and options, at most
 *   20 searches per folder, query size) and writes a workspace file the user imports in Trade
 *   (Settings → Trading → Workspace → Import → Merge). It never touches Trade's saved searches.
 *
 * Trade data: https://www.pathofexile.com/api/trade2/data/{items,stats}, cached for 12 hours in
 * <profile>/trade-data, so a new league's uniques show up as soon as GGG lists them; without a
 * connection the copy shipped with the app is used (trade/…/ee2-query/data/trade, or tradeData/ in the
 * installed runtime). Filters come from shared/tradeFilters.json.
 */
import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {AsyncTool, ToolResult} from './market.ts';

const text = (value: unknown, isError = false): ToolResult =>
  ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1)}], ...(isError ? {isError: true} : {})});

type Entry = {type: string; text?: string; name?: string; flags?: {unique?: boolean}};
type StatEntry = {id: string; text: string; type?: string; option?: {options?: {id: unknown; text: string}[]}};
type TradeData = {items: (Entry & {category: string})[]; stats: (StatEntry & {group: string})[]; source: string};
type FilterGroups = Record<string, Record<string, {options?: string[]; range?: true}>>;

const CACHE_MS = 12 * 3600_000;
const MAX_PER_FOLDER = 20;
const MAX_Q_BYTES = 16 * 1024;
const STAT_GROUP_TYPES = new Set(['and', 'not', 'if', 'count', 'weight', 'weight2']);
const SORT_KEYS = /^(price|indexed|ilvl|stat\.[\w.|]+)$/;

function profileDir() {
  if (process.env.EXILE_DESK_PROFILE) return process.env.EXILE_DESK_PROFILE;
  return join(process.env.APPDATA ?? join(homedir(), '.config'), 'work.exiledesk.personal');
}

/** The copy shipped with the app: the installed runtime's tradeData/, else the repo's vendored data. */
function bundledFile(name: 'items' | 'stats'): string | null {
  for (const url of [new URL(`../../tradeData/${name}.json`, import.meta.url),
    new URL(`../../trade/desktop/src/vendor/ee2-query/data/trade/${name}.json`, import.meta.url)]) {
    const path = fileURLToPath(url);
    if (existsSync(path)) return path;
  }
  return null;
}

async function load(name: 'items' | 'stats'): Promise<{result: unknown[]; source: string}> {
  const dir = join(profileDir(), 'trade-data');
  const cached = join(dir, `${name}.json`);
  if (existsSync(cached) && Date.now() - statSync(cached).mtimeMs < CACHE_MS) {
    return {result: JSON.parse(readFileSync(cached, 'utf8')).result, source: 'pathofexile.com (cached)'};
  }
  try {
    const res = await fetch(`https://www.pathofexile.com/api/trade2/data/${name}`, {
      headers: {'User-Agent': 'ExileDesk/1.0 MCP (personal tool)', Accept: 'application/json'}, signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw Error(`HTTP ${res.status}`);
    const body = await res.text();
    const parsed = JSON.parse(body);
    if (!Array.isArray(parsed.result)) throw Error('unexpected shape');
    mkdirSync(dir, {recursive: true});
    writeFileSync(cached, body);
    return {result: parsed.result, source: 'pathofexile.com (live)'};
  } catch {
    if (existsSync(cached)) return {result: JSON.parse(readFileSync(cached, 'utf8')).result, source: 'pathofexile.com (older cache)'};
    const file = bundledFile(name);
    if (!file) throw Error('Trade data is unavailable: no connection to pathofexile.com and no bundled copy.');
    return {result: JSON.parse(readFileSync(file, 'utf8')).result, source: 'bundled copy'};
  }
}

let dataPromise: Promise<TradeData> | null = null;
let loadedAt = 0;
function tradeData(): Promise<TradeData> {
  if (!dataPromise || Date.now() - loadedAt > CACHE_MS) {
    loadedAt = Date.now();
    dataPromise = Promise.all([load('items'), load('stats')]).then(([items, stats]) => ({
      items: (items.result as {id: string; entries: Entry[]}[]).flatMap(c => c.entries.map(e => ({...e, category: c.id}))),
      stats: (stats.result as {id: string; entries: StatEntry[]}[]).flatMap(g => g.entries.map(e => ({...e, group: g.id}))),
      source: items.source === stats.source ? items.source : `${items.source} / ${stats.source}`,
    }));
    dataPromise.catch(() => {dataPromise = null;});
  }
  return dataPromise;
}

let filterGroups: FilterGroups | null = null;
function filters(): FilterGroups {
  filterGroups ??= (JSON.parse(readFileSync(new URL('../../shared/tradeFilters.json', import.meta.url), 'utf8')) as {groups: FilterGroups}).groups;
  return filterGroups;
}

const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}#%+]+/gu, ' ').split(' ').filter(Boolean);
const matches = (haystack: string, needle: string[]) => {
  const hay = haystack.toLowerCase();
  return needle.every(word => hay.includes(word));
};

// ---- validation --------------------------------------------------------------------------------

type Search = {name?: unknown; query?: unknown; sort?: unknown; allow_unlisted?: unknown};
type Folder = {name?: unknown; searches?: unknown};

/** Problems with one search (empty = fine) and warnings that do not block it. */
export function checkSearch(search: Search, data: TradeData): {errors: string[]; warnings: string[]} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const q = search.query as Record<string, unknown> | undefined;
  if (!q || typeof q !== 'object' || Array.isArray(q)) return {errors: ['"query" must be the trade site query object'], warnings};
  const unlisted = search.allow_unlisted === true;
  const known = new Set(['status', 'name', 'type', 'term', 'stats', 'filters']);
  for (const key of Object.keys(q)) if (!known.has(key)) errors.push(`unknown query field "${key}"`);

  const status = (q.status as {option?: unknown} | undefined)?.option;
  const statusOptions = filters().status_filters?.status?.options ?? ['securable', 'online', 'onlineleague', 'available', 'any'];
  if (status !== undefined && !statusOptions.includes(String(status))) errors.push(`status "${String(status)}" is not one of ${statusOptions.join(', ')}`);
  if (status === undefined) warnings.push('no status: the trade site defaults to online sellers; "securable" = Instant Buyout');

  const name = typeof q.name === 'string' ? q.name : undefined;
  const type = typeof q.type === 'string' ? q.type : undefined;
  if (q.name !== undefined && !name) errors.push('"name" must be a string');
  if (q.type !== undefined && !type) errors.push('"type" must be a string');
  if (name) {
    const bases = [...new Set(data.items.filter(e => e.flags?.unique && e.name === name).map(e => e.type))];
    if (!bases.length) {
      if (unlisted) warnings.push(`"${name}" is not on the trade site yet (allowed by allow_unlisted)`);
      else errors.push(`no unique named "${name}" on the trade site — use find_trade_entries, or allow_unlisted for a new league's items`);
    } else if (type && !bases.includes(type)) errors.push(`"${name}" has base ${bases.join(' / ')}, not "${type}"`);
  } else if (type && !data.items.some(e => e.type === type)) {
    if (unlisted) warnings.push(`base "${type}" is not on the trade site yet`);
    else errors.push(`no base type "${type}" on the trade site`);
  }

  if (q.stats !== undefined) {
    if (!Array.isArray(q.stats)) errors.push('"stats" must be a list of stat groups');
    else for (const [i, group] of (q.stats as Record<string, unknown>[]).entries()) {
      if (!group || !STAT_GROUP_TYPES.has(String(group.type))) {
        errors.push(`stats[${i}].type must be one of ${[...STAT_GROUP_TYPES].join(', ')}`);
        continue;
      }
      if (group.type === 'count' && typeof (group.value as {min?: unknown})?.min !== 'number') errors.push(`stats[${i}] count group needs value.min`);
      for (const filter of Array.isArray(group.filters) ? group.filters as Record<string, unknown>[] : []) {
        const id = String(filter?.id ?? '');
        if (!data.stats.some(s => s.id === id)) errors.push(`stat id "${id}" does not exist — look it up with find_trade_entries kind "stat"`);
        const value = filter?.value as {min?: unknown; max?: unknown} | undefined;
        for (const edge of ['min', 'max'] as const) {
          if (value?.[edge] !== undefined && typeof value[edge] !== 'number') errors.push(`stat "${id}" value.${edge} must be a number`);
        }
      }
    }
  }

  if (q.filters !== undefined) {
    const groups = filters();
    for (const [groupId, group] of Object.entries(q.filters as Record<string, {filters?: Record<string, unknown>; disabled?: unknown}>)) {
      const known = groups[groupId];
      if (!known) {
        errors.push(`unknown filter group "${groupId}" (${Object.keys(groups).join(', ')})`);
        continue;
      }
      for (const [filterId, value] of Object.entries(group?.filters ?? {})) {
        const spec = known[filterId];
        if (!spec) {
          errors.push(`unknown filter "${groupId}.${filterId}"`);
          continue;
        }
        const v = value as {option?: unknown; min?: unknown; max?: unknown};
        if (spec.options) {
          if (v?.option === undefined || !spec.options.includes(String(v.option))) {
            const shown = spec.options.filter(Boolean);
            errors.push(`"${groupId}.${filterId}" option "${String(v?.option)}" is not one of ${shown.slice(0, 25).join(', ')}${shown.length > 25 ? ', …' : ''}`);
          }
        } else if ((v?.min !== undefined && typeof v.min !== 'number') || (v?.max !== undefined && typeof v.max !== 'number') || (v?.min === undefined && v?.max === undefined)) {
          errors.push(`"${groupId}.${filterId}" needs a numeric min and/or max`);
        }
      }
    }
  }

  if (search.sort !== undefined) {
    const sort = search.sort as Record<string, unknown>;
    for (const [key, dir] of Object.entries(sort ?? {})) {
      if (!SORT_KEYS.test(key) || !['asc', 'desc'].includes(String(dir))) errors.push(`sort {"${key}": "${String(dir)}"} is not valid (e.g. {"price": "asc"})`);
    }
  }
  if (!name && !type && !(q.stats as unknown[] | undefined)?.length && !q.filters) errors.push('the search matches everything: add a name, a type, stats or filters');
  return {errors, warnings};
}

let seq = 0;
const nodeId = () => `n_mcp_${Date.now().toString(36)}_${(++seq).toString(36)}`;

/** The workspace document (version 2) or the list of problems; pure, for tests. */
export function buildWorkspace(folders: Folder[], data: TradeData): {doc?: Record<string, unknown>; errors: string[]; warnings: string[]; searches: number} {
  const errors: string[] = [];
  const warnings: string[] = [];
  let count = 0;
  if (!Array.isArray(folders) || !folders.length) return {errors: ['"folders" must be a non-empty list'], warnings, searches: 0};
  const tree = folders.map((folder, f) => {
    const folderName = typeof folder?.name === 'string' && folder.name.trim() ? folder.name.trim().slice(0, 80) : `Folder ${f + 1}`;
    const searches = Array.isArray(folder?.searches) ? folder.searches as Search[] : [];
    if (!searches.length) errors.push(`${folderName}: no searches`);
    if (searches.length > MAX_PER_FOLDER) errors.push(`${folderName}: ${searches.length} searches; GGG allows ${MAX_PER_FOLDER} live searches at once, so split it`);
    const children = searches.map((search, s) => {
      const label = typeof search?.name === 'string' && search.name.trim() ? search.name.trim().slice(0, 80) : `Search ${s + 1}`;
      const checked = checkSearch(search ?? {}, data);
      errors.push(...checked.errors.map(e => `${folderName} › ${label}: ${e}`));
      warnings.push(...checked.warnings.map(w => `${folderName} › ${label}: ${w}`));
      const q = JSON.stringify({query: search?.query, ...(search?.sort ? {sort: search.sort} : {sort: {price: 'asc'}})});
      if (q.length > MAX_Q_BYTES) errors.push(`${folderName} › ${label}: query is larger than 16 KB`);
      count++;
      return {id: nodeId(), kind: 'search', name: label, auto: false, type: 'search', slug: null, live: false, done: false,
        armed: false, notify: {sound: true, orb: true, os: false}, q};
    });
    return {id: nodeId(), kind: 'folder', name: folderName, open: false, children};
  });
  if (count > 300) errors.push(`${count} searches: keep one import under 300`);
  return {doc: errors.length ? undefined : {version: 2, exportedAt: new Date().toISOString(), tree}, errors, warnings, searches: count};
}

function exportDir(): string {
  if (process.env.EXILE_DESK_EXPORTS) return process.env.EXILE_DESK_EXPORTS;
  const downloads = join(process.env.USERPROFILE ?? homedir(), 'Downloads');
  return existsSync(downloads) ? downloads : join(profileDir(), 'exports');
}

function freeName(dir: string, base: string): string {
  const stem = base.replace(/[^\w.-]+/g, '-').replace(/\.json$/i, '').slice(0, 60) || 'exile-desk-searches';
  for (let i = 0; ; i++) {
    const path = join(dir, `${stem}${i ? '-' + (i + 1) : ''}.json`);
    if (!existsSync(path)) return path;
  }
}

const guard = async (work: () => Promise<ToolResult>): Promise<ToolResult> => {
  try { return await work(); } catch (error) { return text(error instanceof Error ? error.message : String(error), true); }
};

export const searchImportTools: AsyncTool[] = [
  {
    name: 'find_trade_entries',
    description: 'Look up what the Path of Exile 2 trade site knows before writing a search: unique names and their base types (kind "unique"), base types (kind "base"), stat filter ids by their text, e.g. "maximum life", "Level of all Spell Skills", "Radius of Chaos Inoculation" (kind "stat"), item categories (kind "category") or the options of a filter (kind "filter", text = filter id such as "rarity", "category", "corrupted", "rune_sockets"). Every word of `text` must match. Use the returned ids and names verbatim in build_search_import.',
    inputSchema: {type: 'object', required: ['kind', 'text'], properties: {
      kind: {type: 'string', enum: ['unique', 'base', 'stat', 'category', 'filter']},
      text: {type: 'string', description: 'Words to match (case-insensitive), e.g. "headhunter" or "movement speed".'},
      stat_group: {type: 'string', description: 'Optional for kind "stat": explicit, implicit, pseudo, enchant, rune, fractured, desecrated…'},
      limit: {type: 'number', description: 'Default 15, at most 50.'},
    }},
    annotations: {readOnlyHint: true, openWorldHint: true},
    runAsync: args => guard(async () => {
      const kind = String(args.kind ?? '');
      const needle = words(String(args.text ?? ''));
      const limit = Math.min(50, Math.max(1, Number(args.limit) || 15));
      if (kind === 'filter') {
        const id = String(args.text ?? '').trim();
        const found = Object.entries(filters()).flatMap(([group, list]) => (list[id] ? [{group, filter: id, ...list[id]}] : []));
        return text(found.length ? found : `No filter "${id}". Filter groups: ${Object.entries(filters()).map(([g, l]) => `${g}: ${Object.keys(l).join(', ')}`).join(' | ')}`);
      }
      if (kind === 'category') {
        const options = filters().type_filters.category.options ?? [];
        return text(options.filter(o => o && matches(o, needle)).slice(0, limit));
      }
      if (!needle.length) return text('Give some words to look for in "text".', true);
      const data = await tradeData();
      if (kind === 'unique') {
        const byName = new Map<string, {bases: Set<string>; category: string}>();
        for (const e of data.items) if (e.flags?.unique && e.name && matches(`${e.name} ${e.type}`, needle)) {
          const row = byName.get(e.name) ?? {bases: new Set(), category: e.category};
          row.bases.add(e.type);
          byName.set(e.name, row);
        }
        return text({source: data.source, uniques: [...byName].slice(0, limit).map(([name, row]) => ({name, bases: [...row.bases], category: row.category}))});
      }
      if (kind === 'base') {
        const bases = [...new Set(data.items.filter(e => !e.flags?.unique && matches(e.type, needle)).map(e => `${e.type} [${e.category}]`))];
        return text({source: data.source, bases: bases.slice(0, limit)});
      }
      if (kind === 'stat') {
        const group = typeof args.stat_group === 'string' ? args.stat_group : '';
        const found = data.stats.filter(s => (!group || s.group === group) && matches(s.text, needle));
        return text({source: data.source, total: found.length,
          stats: found.slice(0, limit).map(s => ({id: s.id, text: s.text.replace(/\n/g, ' / '), group: s.group}))});
      }
      return text('kind must be unique, base, stat, category or filter.', true);
    }),
  },
  {
    name: 'build_search_import',
    description: 'Check a set of Live Search searches and save them as a file the user imports in ExileDesk Trade (Settings → Trading → Workspace → Import → Merge). Folders hold at most 20 searches (GGG\'s live-search limit), so one folder = one live set. Each search: {name, query, sort?, allow_unlisted?} where `query` is the pathofexile.com trade2 query object, e.g. {"status":{"option":"securable"},"name":"Headhunter","type":"Heavy Belt","stats":[{"type":"and","filters":[{"id":"explicit.stat_…","value":{"min":30}}]}],"filters":{"type_filters":{"filters":{"rarity":{"option":"unique"}}},"trade_filters":{"filters":{"price":{"max":50,"option":"divine"}}}}}. Names, bases, stat ids and filter options are checked against the trade site; nothing is written when something is wrong, and the errors say what to fix. Searches carry no league: they run in the league chosen in Trade. Put priorities in names (e.g. "P1 · Headhunter"). The file goes to the user\'s Downloads folder; Trade\'s saved searches are never changed.',
    inputSchema: {type: 'object', required: ['folders'], properties: {
      folders: {type: 'array', items: {type: 'object', required: ['name', 'searches'], properties: {
        name: {type: 'string'},
        searches: {type: 'array', items: {type: 'object', required: ['name', 'query'], properties: {
          name: {type: 'string'}, query: {type: 'object'}, sort: {type: 'object'},
          allow_unlisted: {type: 'boolean', description: 'Allow a unique or base the trade site does not list yet (new league items).'},
        }}},
      }}},
      file_name: {type: 'string', description: 'Optional file name, e.g. "league-start-snipes".'},
      dry_run: {type: 'boolean', description: 'Only check, write nothing.'},
    }},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true},
    runAsync: args => guard(async () => {
      const data = await tradeData();
      const result = buildWorkspace(args.folders as Folder[], data);
      if (result.errors.length) {
        return text({ok: false, written: false, errors: result.errors.slice(0, 60), more_errors: Math.max(0, result.errors.length - 60),
          warnings: result.warnings.slice(0, 20), data_source: data.source}, true);
      }
      const summary = {searches: result.searches, folders: (result.doc!.tree as {name: string; children: unknown[]}[]).map(f => `${f.name} (${f.children.length})`)};
      if (args.dry_run === true) return text({ok: true, written: false, ...summary, warnings: result.warnings, data_source: data.source});
      const dir = exportDir();
      mkdirSync(dir, {recursive: true});
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      const file = freeName(dir, typeof args.file_name === 'string' && args.file_name.trim() ? args.file_name : `exile-desk-searches-${stamp}`);
      writeFileSync(file, JSON.stringify(result.doc, null, 2) + '\n');
      return text({ok: true, written: true, file, ...summary, warnings: result.warnings, data_source: data.source,
        next: 'In ExileDesk Trade: Settings → Trading → Workspace → Import → Merge, pick this file. Open each search once in the new league before turning it live.'});
    }),
  },
];
