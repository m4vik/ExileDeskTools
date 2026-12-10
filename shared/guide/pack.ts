/**
 * Guide packs: one JSON file that carries campaign hints (the Generic layer) and/or builds (the Build
 * layer), so anyone can add their own without touching the code.
 *
 *   { "format": "exile-desk-pack/1", "id": "my-pack", "name": "…",
 *     "generic": { "zones": [ {zone, act?, areaId?, visit?, mode?, steps?, cues?, rewards?} ] },
 *     "builds":  [ <exile-desk-build/1 objects> ],
 *     "entities": { "kind:slug": {name, kind, summary, …} } }
 *
 * - Generic patches merge into the built-in route (`applyGeneric`): `mode: "add"` (default) appends lines
 *   to the zone, `"replace"` swaps the listed fields. A zone the route doesn't know is added to its `act`
 *   (that is how Act 5 / Act 6 hints can arrive before the app ships them).
 * - Builds are the existing `exile-desk-build/1` format, read by the same importer (`fromNative`).
 * - `validatePack` is shared by the app (Builds tab) and the MCP server (mcp/server.ts): errors name the
 *   exact path (`builds[0].zones["The Grelwood"].regex[1].regex`), unknown zones and acts are warnings.
 *
 * A bare `exile-desk-build/1` file or an Exile-UI guide still imports (`readPack` wraps it in a pack).
 */
import {fromNative, importBuild} from './importers.ts';
import {matchesEntry} from './resolve.ts';
import type {BuildGuide, EntityCatalog, GenericRoute, GuideAct, RewardKind, ZoneGuide, ZoneReward} from './schema.ts';
import {BUILD_FORMAT} from './schema.ts';
import {zoneMatches} from '../campaignZoneMatch.ts';
import {placeGemPlan, type GemStep} from '../gemProgress.ts';
import campaignZones from '../campaignZones.json' with {type: 'json'};

export const PACK_FORMAT = 'exile-desk-pack/1';

export type GenericZonePatch = {
  /** English area name as Client.txt writes it ("The Grelwood"); `a|b` lists aliases. */
  zone: string;
  /** Area id from Client.txt ("G1_4"), when known. */
  areaId?: string;
  /** Act id (act1…act6, interlude1…3, interludes). Needed when the zone is new to the route. */
  act?: string;
  /** Which visit of a zone visited several times (towns): 1 = first. Without it every visit gets it. */
  visit?: number;
  /** "add" (default) appends lines; "replace" replaces the fields given here. */
  mode?: 'add' | 'replace';
  steps?: string[];
  cues?: string[];
  rewards?: ZoneReward[];
  areaLevel?: number | string;
  town?: boolean;
  next?: string;
};

export type PackRoute = {
  name: string;
  steps: {name: string; zone: string; hint: string; mini?: string}[];
};

export type GuidePack = {
  format: typeof PACK_FORMAT;
  id: string;
  name: string;
  author?: string;
  version?: string;
  patch?: string;
  updated?: string;
  source?: string;
  description?: string;
  generic?: {zones: GenericZonePatch[]};
  routes?: PackRoute[];
  builds?: BuildGuide[];
  entities?: EntityCatalog;
};

export type PackIssue = {path: string; message: string};
export type PackResult =
  | {ok: true; pack: GuidePack; warnings: PackIssue[]}
  | {ok: false; errors: PackIssue[]; warnings: PackIssue[]};

export const ACT_IDS = ['act1', 'act2', 'act3', 'act4', 'act5', 'act6', 'endgame'];
const legacyAct = (act: string) => /^interlude(?:[123]|s)?$/.test(act);
export const REWARD_KINDS: RewardKind[] = ['skill', 'spirit', 'resist', 'ascendancy', 'life', 'charm', 'weapon-set', 'other'];
const ACT_NAMES: Record<string, string> = {act5: 'Act 5', act6: 'Act 6', interlude1: 'Interlude 1', interlude2: 'Interlude 2', interlude3: 'Interlude 3'};
const MAX_LINE = 400;
const MAX_REGEX = 250;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const key = (name: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? '.' + name : `[${JSON.stringify(name)}]`;

/** True when a zone key names a place the route or the area table knows. */
export function isKnownZone(zone: string, route: GenericRoute | null | undefined): boolean {
  return zone.split('|').some(alias => {
    const name = alias.trim();
    if (!name) return false;
    if (route?.acts.some(act => act.zones.some(entry => matchesEntry(entry, name) || zoneMatches(entry.zone, name)))) return true;
    return AREAS.has(name.toLowerCase());
  });
}

/** Every area id and English name from Client.txt's area table. */
const AREAS = new Set(Object.entries(campaignZones as Record<string, string>).flatMap(([id, name]) => [id.toLowerCase(), name.toLowerCase()]));

class Checker {
  errors: PackIssue[] = [];
  warnings: PackIssue[] = [];
  readonly route: GenericRoute | null | undefined;
  constructor(route: GenericRoute | null | undefined) {this.route = route;}
  error(path: string, message: string) {this.errors.push({path, message});}
  warn(path: string, message: string) {this.warnings.push({path, message});}

  str(value: unknown, path: string, required = false): string | undefined {
    if (value === undefined || value === null || value === '') {
      if (required) this.error(path, 'is required (a non-empty string).');
      return undefined;
    }
    if (typeof value !== 'string') {this.error(path, `must be a string, got ${typeOf(value)}.`); return undefined;}
    const trimmed = value.trim();
    if (!trimmed && required) this.error(path, 'is required (a non-empty string).');
    return trimmed || undefined;
  }

  num(value: unknown, path: string): number | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'number' || !Number.isFinite(value)) {this.error(path, `must be a number, got ${typeOf(value)}.`); return undefined;}
    return value;
  }

  lines(value: unknown, path: string): string[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) {this.error(path, 'must be an array of strings.'); return undefined;}
    const out: string[] = [];
    value.forEach((line, i) => {
      if (typeof line !== 'string') {this.error(`${path}[${i}]`, `must be a string, got ${typeOf(line)}.`); return;}
      if (!line.trim()) return;
      if (line.length > MAX_LINE) this.warn(`${path}[${i}]`, `is ${line.length} characters; keep one action per line (under ${MAX_LINE}).`);
      if (/\[\[/.test(line) && !/\[\[(item|boss|obj|npc|area|gem|reward):[a-z0-9-]+(\|[^\]]+)?\]\]/i.test(line)) {
        this.warn(`${path}[${i}]`, 'has "[[" but not valid entity markup ([[kind:slug|Text]]).');
      }
      out.push(line.trim());
    });
    return out;
  }

  act(value: unknown, path: string): string | undefined {
    const act = this.str(value, path);
    if (act && legacyAct(act)) this.warn(path, 'legacy Interlude from Early Access; excluded from the built-in 1.0 route.');
    else if (act && !ACT_IDS.includes(act) && !this.route?.acts.some(a => a.id === act)) {
      this.warn(path, `"${act}" is not a known act id (${ACT_IDS.slice(0, 9).join(', ')}).`);
    }
    return act;
  }

  zone(name: string, path: string) {
    if (!isKnownZone(name, this.route)) {
      this.warn(path, `zone "${name}" is not in the campaign route. Use the English area name exactly as Client.txt writes it (see list_zones); otherwise the hint never shows.`);
    }
  }

  unknownKeys(raw: Record<string, unknown>, allowed: string[], path: string) {
    for (const name of Object.keys(raw)) {
      if (!allowed.includes(name) && !name.startsWith('$') && !name.startsWith('_')) {
        this.warn(path + key(name), `unknown field "${name}" is ignored (allowed: ${allowed.join(', ')}).`);
      }
    }
  }
}

const typeOf = (value: unknown) => value === null ? 'null' : Array.isArray(value) ? 'an array' : typeof value;

function checkRegexList(c: Checker, value: unknown, path: string) {
  if (value === undefined) return;
  if (!Array.isArray(value)) {c.error(path, 'must be an array of {label, regex}.'); return;}
  value.forEach((entry, i) => {
    const at = `${path}[${i}]`;
    if (!isRecord(entry)) {c.error(at, 'must be an object {label, regex}.'); return;}
    const regex = c.str(entry.regex, at + '.regex', true);
    if (regex && regex.length > MAX_REGEX) c.error(at + '.regex', `is ${regex.length} characters; the game search takes at most ${MAX_REGEX}.`);
    if (regex) {try {new RegExp(regex.replace(/^"|"$/g, '').replace(/"\s*"/g, '|').replace(/!/g, ''), 'i');} catch {c.warn(at + '.regex', 'does not parse as a regular expression; check quotes and brackets.');}}
    c.str(entry.label, at + '.label');
    if (entry.act !== undefined) c.act(entry.act, at + '.act');
    c.num(entry.minLevel, at + '.minLevel');
    c.num(entry.maxLevel, at + '.maxLevel');
  });
}

const BUILD_KEYS = ['format', 'id', 'name', 'className', 'ascendancy', 'author', 'source', 'patch', 'updated', 'summary', 'origin', 'pack',
  'zones', 'acts', 'breakpoints', 'vendorRegex', 'vendorChecks', 'bosses', 'gemsByLevel', 'loadouts', 'gemPlan'];

function checkDropPlan(c: Checker, raw: unknown, path: string) {
  if (!isRecord(raw)) {c.error(path, 'must be an object {plans, targets, swaps}.'); return;}
  c.unknownKeys(raw, ['plans', 'targets', 'swaps'], path);
  for (const section of ['plans', 'targets', 'swaps'] as const) {
    const entries = raw[section];
    if (entries === undefined) continue;
    if (!isRecord(entries)) {c.error(path + '.' + section, 'must be an object keyed by act id.'); continue;}
    for (const [act, entry] of Object.entries(entries)) {
      const at = path + '.' + section + key(act);
      c.act(act, at);
      if (section === 'swaps') {c.lines(entry, at); continue;}
      if (section === 'targets') {
        if (!Array.isArray(entry)) {c.error(at, 'must be an array of [skill, ...supports] rows.'); continue;}
        entry.forEach((row, i) => {
          const rowPath = `${at}[${i}]`;
          if (!c.lines(row, rowPath)?.length && Array.isArray(row)) c.error(rowPath, 'must name a skill.');
        });
        continue;
      }
      if (!isRecord(entry)) {c.error(at, 'must be an object {Skill, Support}.'); continue;}
      c.unknownKeys(entry, ['Skill', 'Support'], at);
      for (const kind of ['Skill', 'Support'] as const) {
        const picks = entry[kind];
        if (picks === undefined) continue;
        const pickPath = at + '.' + kind;
        if (!Array.isArray(picks)) {c.error(pickPath, 'must be an array of [tier, gem, target?, note?] rows.'); continue;}
        picks.forEach((row, i) => {
          const rowPath = `${pickPath}[${i}]`;
          if (!Array.isArray(row)) {c.error(rowPath, 'must be [tier, gem, target?, note?].'); return;}
          const tier = c.num(row[0], rowPath + '[0]');
          if (tier === undefined || !Number.isInteger(tier) || tier < 0) c.error(rowPath + '[0]', 'use a whole gem level (0 for upgrades).');
          c.str(row[1], rowPath + '[1]', true);
          c.str(row[2], rowPath + '[2]');
          c.str(row[3], rowPath + '[3]');
        });
      }
    }
  }
}

/** Field-by-field check of one build; normalising is left to `fromNative`. */
function checkBuild(c: Checker, raw: unknown, path: string) {
  if (!isRecord(raw)) {c.error(path, 'must be a build object.'); return;}
  c.unknownKeys(raw, BUILD_KEYS, path);
  if (raw.format !== undefined && raw.format !== BUILD_FORMAT) c.error(path + '.format', `must be "${BUILD_FORMAT}" (or left out).`);
  c.str(raw.name, path + '.name', true);
  for (const field of ['id', 'className', 'ascendancy', 'author', 'source', 'patch', 'updated', 'summary']) c.str(raw[field], `${path}.${field}`);
  if (typeof raw.updated === 'string' && raw.updated && !/^\d{4}-\d{2}-\d{2}/.test(raw.updated)) c.warn(path + '.updated', 'should be a date YYYY-MM-DD.');
  if (raw.zones !== undefined) {
    if (!isRecord(raw.zones)) c.error(path + '.zones', 'must be an object keyed by zone name.');
    else for (const [zone, notes] of Object.entries(raw.zones)) {
      const at = path + '.zones' + key(zone);
      c.zone(zone, at);
      if (!isRecord(notes)) {c.error(at, 'must be an object {gems, notes, regex}.'); continue;}
      c.unknownKeys(notes, ['gems', 'notes', 'regex'], at);
      c.lines(notes.gems, at + '.gems');
      c.lines(notes.notes, at + '.notes');
      checkRegexList(c, notes.regex, at + '.regex');
    }
  }
  if (raw.acts !== undefined) {
    if (!isRecord(raw.acts)) c.error(path + '.acts', 'must be an object keyed by act id (act1, act2…).');
    else for (const [act, notes] of Object.entries(raw.acts)) {
      const at = path + '.acts' + key(act);
      c.act(act, at);
      if (!isRecord(notes)) {c.error(at, 'must be an object {summary, notes, tree}.'); continue;}
      c.unknownKeys(notes, ['summary', 'notes', 'tree'], at);
      c.str(notes.summary, at + '.summary');
      c.lines(notes.notes, at + '.notes');
      c.str(notes.tree, at + '.tree');
    }
  }
  const list = (field: string, each: (entry: Record<string, unknown>, at: string) => void) => {
    const value = raw[field];
    if (value === undefined) return;
    if (!Array.isArray(value)) {c.error(`${path}.${field}`, 'must be an array.'); return;}
    value.forEach((entry, i) => {
      const at = `${path}.${field}[${i}]`;
      if (!isRecord(entry)) c.error(at, 'must be an object.');
      else each(entry, at);
    });
  };
  list('breakpoints', (b, at) => {c.str(b.text, at + '.text', true); if (b.act !== undefined) c.act(b.act, at + '.act'); c.num(b.minLevel, at + '.minLevel'); c.num(b.maxLevel, at + '.maxLevel');});
  checkRegexList(c, raw.vendorRegex, path + '.vendorRegex');
  const checks = new Set<string>();
  list('vendorChecks', (check, at) => {
    c.unknownKeys(check, ['id', 'act', 'zone', 'minLevel', 'maxLevel', 'title', 'detail'], at);
    const id = c.str(check.id, at + '.id', true);
    if (id && checks.has(id)) c.error(at + '.id', 'must be unique within the build.');
    if (id) checks.add(id);
    if (c.str(check.act, at + '.act', true)) c.act(check.act, at + '.act');
    const zone = c.str(check.zone, at + '.zone', true);
    if (zone) c.zone(zone, at + '.zone');
    const minLevel = c.num(check.minLevel, at + '.minLevel');
    const maxLevel = c.num(check.maxLevel, at + '.maxLevel');
    if (minLevel === undefined || !Number.isInteger(minLevel) || minLevel < 1) c.error(at + '.minLevel', 'use a positive whole character level.');
    if (maxLevel !== undefined && (!Number.isInteger(maxLevel) || maxLevel < (minLevel ?? 1))) c.error(at + '.maxLevel', 'use a whole level at or above minLevel.');
    c.str(check.title, at + '.title', true);
    c.str(check.detail, at + '.detail', true);
  });
  list('bosses', (b, at) => {c.str(b.boss, at + '.boss', true); c.str(b.text, at + '.text', true); const z = c.str(b.zone, at + '.zone'); if (z) c.zone(z, at + '.zone');});
  list('loadouts', (l, at) => {
    c.str(l.label, at + '.label', true);
    if (l.act !== undefined) c.act(l.act, at + '.act');
    if (l.skills !== undefined && !Array.isArray(l.skills)) c.error(at + '.skills', 'must be an array of {gem, supports}.');
    if (Array.isArray(l.skills)) l.skills.forEach((s, i) => {
      const sp = `${at}.skills[${i}]`;
      if (!isRecord(s)) {c.error(sp, 'must be an object {gem, supports}.'); return;}
      c.str(s.gem, sp + '.gem', true);
      c.lines(s.supports, sp + '.supports');
      if (s.weaponSet !== undefined && s.weaponSet !== 1 && s.weaponSet !== 2 && s.weaponSet !== 'both') c.error(sp + '.weaponSet', 'must be 1, 2 or "both".');
      c.num(s.level, sp + '.level');
    });
    if (l.gear !== undefined && !Array.isArray(l.gear)) c.error(at + '.gear', 'must be an array of {slot, item, mods}.');
    if (Array.isArray(l.gear)) l.gear.forEach((g, i) => {
      const gp = `${at}.gear[${i}]`;
      if (!isRecord(g)) {c.error(gp, 'must be an object {slot, item, mods}.'); return;}
      c.str(g.item, gp + '.item', true);
      c.str(g.slot, gp + '.slot');
      c.lines(g.mods, gp + '.mods');
    });
  });
  if (raw.gemPlan !== undefined) {
    const at = path + '.gemPlan';
    if (!isRecord(raw.gemPlan)) c.error(at, 'must be an object {points, drops}.');
    else {
      const points = raw.gemPlan.points;
      if (points !== undefined && !Array.isArray(points)) c.error(at + '.points', 'must be an array.');
      if (Array.isArray(points)) points.forEach((p, i) => {
        const pp = `${at}.points[${i}]`;
        if (!isRecord(p)) {c.error(pp, 'must be an object {zone, step?, actions}.'); return;}
        const zone = c.str(p.zone, pp + '.zone', true);
        if (zone) c.zone(zone, pp + '.zone');
        c.str(p.step, pp + '.step');
        if (!Array.isArray(p.actions) || !p.actions.length) {c.error(pp + '.actions', 'must be a non-empty array.'); return;}
        p.actions.forEach((a, j) => {
          const ap = `${pp}.actions[${j}]`;
          if (!isRecord(a)) {c.error(ap, 'must be an object {source, gem, …}.'); return;}
          c.str(a.gem, ap + '.gem', true);
          c.str(a.source, ap + '.source');
          for (const field of ['target', 'from', 'replace']) c.str(a[field], ap + '.' + field);
          if (a.kind === 'Support' && !a.target) c.warn(ap + '.target', 'name the skill this support links to so it appears in the right group.');
          if (a.kind !== undefined && !['Skill', 'Support', 'Spirit'].includes(a.kind as string)) c.error(ap + '.kind', 'must be "Skill", "Support" or "Spirit".');
          if (a.remove !== undefined && a.remove !== true) c.error(ap + '.remove', 'must be true when present.');
          if (a.remove === true) {
            for (const field of ['from', 'replace', 'level', 'rewardZone']) {
              if (a[field] !== undefined) c.error(ap + '.' + field, 'cannot be used with remove.');
            }
            if (a.kind === 'Support' && !a.target) c.error(ap + '.target', 'a support removal needs its current skill.');
          }
          c.num(a.level, ap + '.level');
          c.num(a.minLevel, ap + '.minLevel');
          const rewardZone = c.str(a.rewardZone, ap + '.rewardZone');
          if (rewardZone) c.zone(rewardZone, ap + '.rewardZone');
        });
      });
      if (raw.gemPlan.drops !== undefined) checkDropPlan(c, raw.gemPlan.drops, at + '.drops');
    }
  }
}

const ZONE_PATCH_KEYS = ['zone', 'areaId', 'act', 'visit', 'mode', 'steps', 'cues', 'rewards', 'areaLevel', 'town', 'next'];

function checkGeneric(c: Checker, raw: unknown, path: string): GenericZonePatch[] {
  if (!isRecord(raw)) {c.error(path, 'must be an object {zones: [...]}.'); return [];}
  c.unknownKeys(raw, ['zones'], path);
  if (!Array.isArray(raw.zones)) {c.error(path + '.zones', 'must be an array of zone patches.'); return [];}
  const out: GenericZonePatch[] = [];
  raw.zones.forEach((entry, i) => {
    const at = `${path}.zones[${i}]`;
    if (!isRecord(entry)) {c.error(at, 'must be an object {zone, steps, …}.'); return;}
    c.unknownKeys(entry, ZONE_PATCH_KEYS, at);
    const zone = c.str(entry.zone, at + '.zone', true);
    const areaId = c.str(entry.areaId, at + '.areaId');
    const act = entry.act !== undefined ? c.act(entry.act, at + '.act') : undefined;
    if (zone && !isKnownZone(zone, c.route) && !(areaId && isKnownZone(areaId, c.route))) {
      if (act) c.warn(at + '.zone', `"${zone}" is not in the route yet: it is added as a new zone at the end of ${act}.`);
      else c.warn(at + '.zone', `"${zone}" is not in the route and has no "act", so it is ignored. Add "act" to create it.`);
    }
    const mode = entry.mode === undefined ? undefined : entry.mode === 'add' || entry.mode === 'replace' ? entry.mode : (c.error(at + '.mode', 'must be "add" or "replace".'), undefined);
    const visit = c.num(entry.visit, at + '.visit');
    if (visit !== undefined && (!Number.isInteger(visit) || visit < 1)) c.error(at + '.visit', 'must be a whole number from 1.');
    const steps = c.lines(entry.steps, at + '.steps');
    const cues = c.lines(entry.cues, at + '.cues');
    let rewards: ZoneReward[] | undefined;
    if (entry.rewards !== undefined) {
      if (!Array.isArray(entry.rewards)) c.error(at + '.rewards', 'must be an array of {kind, text}.');
      else rewards = entry.rewards.flatMap((r, j) => {
        const rp = `${at}.rewards[${j}]`;
        if (!isRecord(r)) {c.error(rp, 'must be an object {kind, text}.'); return [];}
        const text = c.str(r.text, rp + '.text', true);
        const kind = REWARD_KINDS.includes(r.kind as RewardKind) ? r.kind as RewardKind : (c.warn(rp + '.kind', `"${String(r.kind)}" is not one of ${REWARD_KINDS.join(', ')}; "other" is used.`), 'other');
        if (!text) return [];
        const reward: ZoneReward = {kind, text};
        const quest = c.str(r.quest, rp + '.quest');
        if (quest) reward.quest = quest;
        if (r.scope !== undefined) {
          if (r.scope === 'optional' || r.scope === 'story' || r.scope === 'league') reward.scope = r.scope;
          else c.error(rp + '.scope', 'must be "optional", "story" or "league".');
        }
        if (r.permanent !== undefined) {
          if (typeof r.permanent === 'boolean') reward.permanent = r.permanent;
          else c.error(rp + '.permanent', 'must be a boolean.');
        }
        const source = c.str(r.source, rp + '.source');
        if (source && /^https?:\/\//i.test(source)) reward.source = source;
        else if (source) c.error(rp + '.source', 'must be an HTTP(S) source URL.');
        return [reward];
      });
    }
    if (!steps?.length && !cues?.length && !rewards?.length && mode !== 'replace') c.warn(at, 'has no steps, cues or rewards.');
    if (!zone) return;
    const patch: GenericZonePatch = {zone};
    if (areaId) patch.areaId = areaId;
    if (act) patch.act = act;
    if (visit !== undefined) patch.visit = visit;
    if (mode) patch.mode = mode;
    if (steps) patch.steps = steps;
    if (cues) patch.cues = cues;
    if (rewards) patch.rewards = rewards;
    if (typeof entry.areaLevel === 'number' || typeof entry.areaLevel === 'string') patch.areaLevel = entry.areaLevel;
    if (typeof entry.town === 'boolean') patch.town = entry.town;
    const next = c.str(entry.next, at + '.next');
    if (next) patch.next = next;
    out.push(patch);
  });
  return out;
}

function checkEntities(c: Checker, raw: unknown, path: string): EntityCatalog | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {c.error(path, 'must be an object keyed by "kind:slug".'); return undefined;}
  const out: EntityCatalog = {};
  for (const [id, entity] of Object.entries(raw)) {
    const at = path + key(id);
    if (!/^[a-z]+:[a-z0-9-]+$/.test(id)) {c.error(at, 'key must look like "kind:slug" (lowercase, dashes).'); continue;}
    if (!isRecord(entity)) {c.error(at, 'must be an object {name, kind, summary}.'); continue;}
    const name = c.str(entity.name, at + '.name', true);
    const summary = c.str(entity.summary, at + '.summary', true);
    if (!name || !summary) continue;
    out[id] = {...entity, id, kind: typeof entity.kind === 'string' ? entity.kind : id.split(':')[0], name, summary} as EntityCatalog[string];
  }
  return out;
}

function checkRoutes(c: Checker, value: unknown): PackRoute[] | undefined {
  if (value === undefined) return;
  if (!Array.isArray(value)) {c.error('$.routes', 'must be an array of named routes.'); return;}
  const routes: PackRoute[] = [];
  const names = new Set<string>();
  value.forEach((route, i) => {
    const at = `$.routes[${i}]`;
    if (!isRecord(route)) {c.error(at, 'must be an object with name and steps.'); return;}
    c.unknownKeys(route, ['name', 'steps'], at);
    const name = c.str(route.name, at + '.name', true);
    if (name && names.has(name)) c.error(at + '.name', 'must be unique within the pack.');
    if (name) names.add(name);
    if (!Array.isArray(route.steps) || !route.steps.length) {
      c.error(at + '.steps', 'must be a non-empty array in timer order.');
      return;
    }
    const steps: PackRoute['steps'] = [];
    route.steps.forEach((step, j) => {
      const field = `${at}.steps[${j}]`;
      if (!isRecord(step)) {c.error(field, 'must be a step object.'); return;}
      c.unknownKeys(step, ['name', 'zone', 'hint', 'mini'], field);
      const stepName = c.str(step.name, field + '.name', true);
      // An explicit empty zone is a manual milestone. Missing the key is usually an authoring error.
      if (typeof step.zone !== 'string') {c.error(field + '.zone', 'use an English destination, area id, or "" for manual split.'); return;}
      const zone = step.zone.trim();
      const hint = c.str(step.hint, field + '.hint') ?? '';
      const mini = c.str(step.mini, field + '.mini');
      if (stepName) steps.push({name: stepName, zone, hint, ...(mini ? {mini} : {})});
    });
    if (name) routes.push({name, steps});
  });
  return routes;
}

export type ValidateOptions = {route?: GenericRoute | null; steps?: readonly GemStep[]};

/** Checks a parsed pack. On success the pack is normalised: builds go through the build importer. */
export function validatePack(raw: unknown, options: ValidateOptions = {}): PackResult {
  const c = new Checker(options.route);
  if (!isRecord(raw)) {c.error('$', 'the file must be a JSON object.'); return {ok: false, errors: c.errors, warnings: c.warnings};}
  c.unknownKeys(raw, ['format', 'id', 'name', 'author', 'version', 'patch', 'updated', 'source', 'description', 'generic', 'builds', 'entities', 'routes'], '$');
  if (raw.format !== PACK_FORMAT) c.error('$.format', `must be "${PACK_FORMAT}".`);
  const name = c.str(raw.name, '$.name', true);
  const rawId = c.str(raw.id, '$.id');
  if (rawId && !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(rawId)) c.error('$.id', 'use lowercase letters, digits, ".", "_" or "-" (max 64).');
  const meta: Partial<GuidePack> = {};
  for (const field of ['author', 'version', 'patch', 'updated', 'source', 'description'] as const) {
    const value = c.str(raw[field], '$.' + field);
    if (value) meta[field] = value;
  }
  const routes = checkRoutes(c, raw.routes);
  const generic = raw.generic === undefined ? undefined : checkGeneric(c, raw.generic, '$.generic');
  if (raw.builds !== undefined && !Array.isArray(raw.builds)) c.error('$.builds', 'must be an array of builds.');
  const rawBuilds = Array.isArray(raw.builds) ? raw.builds : [];
  rawBuilds.forEach((build, i) => checkBuild(c, build, `$.builds[${i}]`));
  const entities = checkEntities(c, raw.entities, '$.entities');
  if (!routes?.length && !generic?.length && !rawBuilds.length && !Object.keys(entities ?? {}).length) c.error('$', 'the pack has no routes, generic hints, builds or entities.');
  if (c.errors.length || !name) return {ok: false, errors: c.errors, warnings: c.warnings};

  const id = rawId || slug(name) || 'pack';
  const builds: BuildGuide[] = [];
  const seen = new Set<string>();
  rawBuilds.forEach((build, i) => {
    const result = fromNative({...(build as Record<string, unknown>), format: BUILD_FORMAT});
    if (!result.ok) {c.error(`$.builds[${i}]`, result.error); return;}
    for (const warning of result.warnings) c.warn(`$.builds[${i}]`, warning);
    if (seen.has(result.build.id)) c.error(`$.builds[${i}].id`, `duplicate build id "${result.build.id.replace(/^import:/, '')}".`);
    seen.add(result.build.id);
    if (options.steps && result.build.gemPlan?.points.length) {
      const candidates = [options.steps, ...(routes ?? []).map(route => route.steps)];
      const issues = candidates.map(steps => {
        const warnings: PackIssue[] = [];
        let pointIndex = 0;
        placeGemPlan(steps, result.build.gemPlan, undefined, (point, index) => {
          const path = `$.builds[${i}].gemPlan.points[${pointIndex++}]`;
          if (index < 0) warnings.push({path, message: `"${point.zone}" cannot be placed in order on this timer route.`});
          else if (point.step && point.step !== steps[index].name) warnings.push({path: path + '.step', message: `"${point.step}" does not match this zone and visit; the action falls back to "${steps[index].name}".`});
        });
        return warnings;
      });
      for (const warning of issues.reduce((best, list) => list.length < best.length ? list : best)) c.warn(warning.path, warning.message);
    }
    builds.push({...result.build, pack: id});
  });
  if (c.errors.length) return {ok: false, errors: c.errors, warnings: c.warnings};
  const pack: GuidePack = {format: PACK_FORMAT, id, name, ...meta};
  if (routes?.length) pack.routes = routes;
  if (generic?.length) pack.generic = {zones: generic};
  if (builds.length) pack.builds = builds;
  if (entities && Object.keys(entities).length) pack.entities = entities;
  return {ok: true, pack, warnings: c.warnings};
}

/**
 * Reads any file the Builds tab accepts: a pack, a bare `exile-desk-build/1` build, or an Exile-UI /
 * CobraWeed guide. Single builds are wrapped in a one-build pack, so everything is stored the same way.
 */
export function readPack(text: string, fileName?: string, options: ValidateOptions = {}): PackResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch (error) {
    return {ok: false, errors: [{path: '$', message: `not valid JSON (${error instanceof Error ? error.message : String(error)}).`}], warnings: []};
  }
  if (isRecord(raw) && raw.format === PACK_FORMAT) return validatePack(raw, options);
  if (isRecord(raw) && raw.format === BUILD_FORMAT) {
    const wrapped = validatePack({format: PACK_FORMAT, id: typeof raw.id === 'string' && raw.id ? slug(raw.id) : undefined, name: raw.name, builds: [raw]}, options);
    return wrapped.ok ? wrapped : {...wrapped, errors: wrapped.errors.map(e => ({...e, path: e.path.replace(/^\$\.builds\[0\]/, '$')}))};
  }
  const result = importBuild(text, fileName);
  if (!result.ok) return {ok: false, errors: [{path: '$', message: result.error + ` Expected "format": "${PACK_FORMAT}".`}], warnings: []};
  const id = slug(result.build.id.replace(/^import:/, '')) || 'build';
  return {ok: true, pack: {format: PACK_FORMAT, id, name: result.build.name, source: result.build.source, builds: [{...result.build, pack: id}]},
    warnings: result.warnings.map(message => ({path: '$', message}))};
}

/** Errors and warnings as short lines for a message box or an MCP reply. */
export function formatIssues(issues: PackIssue[], limit = 12): string {
  const lines = issues.slice(0, limit).map(issue => `${issue.path} ${issue.message}`);
  if (issues.length > limit) lines.push(`…and ${issues.length - limit} more.`);
  return lines.join('\n');
}

const dedupe = (lines: string[]) => [...new Set(lines)];
/** The route keeps the three interludes in one act, "interludes"; a pack may name each one. */
const sameAct = (routeAct: string, wanted: string) => routeAct === wanted
  || (routeAct === 'interludes' && /^interlude\d?$/.test(wanted)) || (wanted === 'interludes' && routeAct.startsWith('interlude'));

/**
 * The built-in route with the packs' generic patches applied, in order. The route itself is not changed.
 * A patch with `visit` touches only that visit of a repeated zone; a zone the route lacks is added to
 * `act` (creating the act after the others when needed); a patch with neither is skipped.
 */
export function applyGeneric(route: GenericRoute, patches: readonly GenericZonePatch[]): GenericRoute {
  if (!patches.length) return route;
  const acts: GuideAct[] = route.acts.map(act => ({...act, zones: act.zones.map(zone => ({...zone}))}));
  for (const patch of patches) {
    if (patch.act && legacyAct(patch.act) && !acts.some(a => legacyAct(a.id))) continue;
    const hits: ZoneGuide[] = [];
    for (const act of acts) {
      if (patch.act && !sameAct(act.id, patch.act)) continue;
      for (const zone of act.zones) {
        if ((patch.areaId && zone.areaId && zone.areaId.toLowerCase() === patch.areaId.toLowerCase()) || matchesEntry(zone, patch.zone) || zoneMatches(zone.zone, patch.zone)) hits.push(zone);
      }
    }
    const targets = patch.visit ? hits.slice(patch.visit - 1, patch.visit) : hits;
    if (!targets.length) {
      if (!patch.act || hits.length) continue;
      let act = acts.find(a => a.id === patch.act);
      if (!act) {
        act = {id: patch.act, name: ACT_NAMES[patch.act] ?? patch.act.replace(/^act(\d)/, 'Act $1'), zones: []};
        acts.push(act);
      }
      act.zones.push({zone: patch.zone, ...(patch.areaId ? {areaId: patch.areaId} : {}), ...(patch.areaLevel !== undefined ? {areaLevel: patch.areaLevel} : {}),
        ...(patch.town ? {town: true} : {}), steps: patch.steps ?? [], ...(patch.cues ? {cues: patch.cues} : {}),
        ...(patch.rewards ? {rewards: patch.rewards} : {}), ...(patch.next ? {next: patch.next} : {})});
      continue;
    }
    for (const zone of targets) {
      if (patch.mode === 'replace') {
        if (patch.steps) zone.steps = [...patch.steps];
        if (patch.cues) zone.cues = [...patch.cues];
        if (patch.rewards) zone.rewards = [...patch.rewards];
      } else {
        if (patch.steps) zone.steps = dedupe([...zone.steps, ...patch.steps]);
        if (patch.cues) zone.cues = dedupe([...(zone.cues ?? []), ...patch.cues]);
        if (patch.rewards) zone.rewards = [...(zone.rewards ?? []), ...patch.rewards.filter(r => !zone.rewards?.some(o => o.text === r.text))];
      }
      if (patch.areaId) zone.areaId = patch.areaId;
      if (patch.town !== undefined) zone.town = patch.town;
      if (patch.areaLevel !== undefined) zone.areaLevel = patch.areaLevel;
      if (patch.next) zone.next = patch.next;
    }
  }
  return {...route, acts};
}

/** Every zone of the route as a "replace" patch: the editable export of the generic hints. */
export function genericToPatches(route: GenericRoute): GenericZonePatch[] {
  const seen = new Map<string, number>();
  const all = route.acts.flatMap(act => act.zones.map(zone => ({act, zone})));
  const count = new Map<string, number>();
  const visitKey = (act: GuideAct, zone: ZoneGuide) => JSON.stringify([act.id, zone.zone]);
  for (const {act, zone} of all) {
    const id = visitKey(act, zone);
    count.set(id, (count.get(id) ?? 0) + 1);
  }
  return all.map(({act, zone}) => {
    const id = visitKey(act, zone);
    const visit = (seen.get(id) ?? 0) + 1;
    seen.set(id, visit);
    const patch: GenericZonePatch = {act: act.id, zone: zone.zone};
    if (zone.areaId) patch.areaId = zone.areaId;
    if (zone.areaLevel !== undefined) patch.areaLevel = zone.areaLevel;
    if (zone.town !== undefined) patch.town = zone.town;
    if (zone.next) patch.next = zone.next;
    if ((count.get(id) ?? 0) > 1) patch.visit = visit;
    patch.mode = 'replace';
    patch.steps = [...zone.steps];
    if (zone.cues?.length) patch.cues = [...zone.cues];
    if (zone.rewards?.length) patch.rewards = zone.rewards.map(r => ({...r}));
    return patch;
  });
}

/** A build as it goes into a pack file: no app-only fields, ids without the "import:"/"builtin:" prefix. */
export function exportBuild(build: BuildGuide): Record<string, unknown> {
  const {origin: _origin, pack: _pack, ...rest} = build;
  const clean = JSON.parse(JSON.stringify({...rest, id: slug(build.id.replace(/^(import|builtin):/, '')) || slug(build.name)})) as Record<string, unknown>;
  // Empty arrays the importer adds to every zone are noise in a file people edit by hand.
  if (isRecord(clean.zones)) for (const notes of Object.values(clean.zones)) {
    if (isRecord(notes)) for (const field of ['gems', 'notes', 'regex']) if (Array.isArray(notes[field]) && !(notes[field] as unknown[]).length) delete notes[field];
  }
  return clean;
}

export function makePack(meta: {id: string; name: string} & Partial<Omit<GuidePack, 'format' | 'generic' | 'builds'>>, parts: {generic?: GenericZonePatch[]; builds?: BuildGuide[]; entities?: EntityCatalog; routes?: PackRoute[]}) {
  return {
    format: PACK_FORMAT, ...meta,
    ...(parts.routes?.length ? {routes: parts.routes} : {}),
    ...(parts.generic?.length ? {generic: {zones: parts.generic}} : {}),
    ...(parts.builds?.length ? {builds: parts.builds.map(exportBuild)} : {}),
    ...(parts.entities && Object.keys(parts.entities).length ? {entities: parts.entities} : {}),
  };
}

/** A small example build for templates and the AI prompt. */
export const EXAMPLE_BUILD = {
  format: BUILD_FORMAT,
  id: 'my-build',
  name: 'My Build Name',
  className: 'Sorceress',
  ascendancy: 'Stormweaver',
  author: 'your name',
  source: 'https://mobalytics.gg/poe-2/builds/…',
  patch: '1.0.0',
  updated: '2026-12-10',
  summary: 'One line: what the build is and what it needs from the campaign.',
  acts: {act1: {summary: 'What the build does in Act 1.', notes: [
    'One action per line. Cast [[gem:frost-bomb|Frost Bomb]] on rares and bosses, then [[gem:ice-nova|Ice Nova]].',
    'Gem levels by the end of Act 1: Ice Nova 5, Frost Bomb 3.',
  ], tree: 'Passive path for the act.'}},
  zones: {'The Riverbank': {gems: ['Uncut Skill Gem (Lv 1) → [[gem:ice-nova|Ice Nova]]'], notes: ['Kill [[boss:the-bloated-miller|The Bloated Miller]] after socketing the gem.']}},
  breakpoints: [{text: 'Swap to a +1 cold wand at level 12', act: 'act1', minLevel: 12}],
  vendorRegex: [{label: 'Vendor: wands with + cold', regex: '"\\+1.*cold"', act: 'act1', maxLevel: 20}],
  vendorChecks: [{id: 'early-wand', act: 'act1', zone: 'Clearfell Encampment', minLevel: 6, maxLevel: 15, title: 'Compare cold wands', detail: 'Ask [[npc:renly|Renly]] for wands with +levels to cold spell skills. Check again on the next visit if there is no upgrade.'}],
  bosses: [{boss: 'The Bloated Miller', zone: 'The Riverbank', text: 'Stay at range; kite the slam.'}],
  loadouts: [{label: 'Act 1', act: 'act1', skills: [
    {gem: 'Ice Nova', supports: ['Cold Attunement', 'Ice Bite I'], weaponSet: 1, level: 1},
    {gem: 'Frost Bomb', supports: ['Concentrated Area'], weaponSet: 1, level: 6},
  ], gear: [{slot: 'Weapon', item: 'Withered Wand', mods: ['+1 to Level of all Cold Spell Skills']}]}],
  gemPlan: {
    // CURRENT LINKS: only guaranteed pickups, where the player receives them.
    points: [
      {zone: 'The Riverbank', actions: [{source: 'Bloated Miller · Uncut Skill Gem (Lv 1)', gem: 'Ice Nova', kind: 'Skill', level: 1}]},
      {zone: 'The Grelwood', actions: [{source: 'Areagne · Uncut Support Gem (Lv 1)', gem: 'Cold Attunement', kind: 'Support', target: 'Ice Nova', level: 1}]},
      {zone: 'The Red Vale', actions: [{source: 'The Rust King · Uncut Skill Gem (Lv 3)', gem: 'Frost Bomb', kind: 'Skill', level: 3}]},
    ],
    drops: {
      // Random drops, in priority order: [Uncut level or support tier (0 = upgrade an owned skill), gem, target, note].
      plans: {act1: {
        Skill: [[0, 'Ice Nova', null, 'Upgrade first: main clear'], [0, 'Frost Bomb', null, 'Second upgrade']],
        Support: [[1, 'Ice Bite I', 'Ice Nova', 'First random support'], [1, 'Concentrated Area', 'Frost Bomb', 'Second']],
      }},
      // TARGET LINKS at the end of the act, supports in priority order.
      targets: {act1: [['Ice Nova', 'Cold Attunement', 'Ice Bite I'], ['Frost Bomb', 'Concentrated Area']]},
      swaps: {act1: ['Keep Cold Attunement on Ice Nova; Ice Bite I is the next support.', 'Compare wands with +cold spell levels at every town visit.']},
    },
  },
} as const;

/** Example generic patches including a repeated town visit. */
export const EXAMPLE_GENERIC: GenericZonePatch[] = [
  {act: 'act1', zone: 'The Grelwood', mode: 'add', steps: ['Tip: your own advice for this zone, one action per line.']},
  {act: 'act1', zone: 'Clearfell Encampment', visit: 2, mode: 'add', steps: ['Only on the second visit: talk to [[npc:renly|Renly]] before leaving.']},
];

/** A small pack that shows every part: generic additions and one build. For prompts and the MCP server. */
const EXAMPLE_ROUTES: PackRoute[] = [{name: 'Acts 5–6 · authoring template', steps: [
  {name: 'Act 5 · Manual template', zone: '', hint: 'Replace with a confirmed destination or split manually after Act 5.'},
  {name: 'Act 6 · Manual template', zone: '', hint: 'Replace with a confirmed destination or split manually after Act 6.'},
]}];

export function examplePack(patch = '1.0.0') {
  return {format: PACK_FORMAT, id: 'my-pack', name: 'My hints and builds', author: 'your name', version: '1', patch,
    routes: EXAMPLE_ROUTES, generic: {zones: EXAMPLE_GENERIC}, builds: [EXAMPLE_BUILD]};
}

/** The editable template: every generic zone of the route plus one example build. */
export function packTemplate(route: GenericRoute) {
  return makePack({id: 'my-pack', name: 'My hints and builds', author: 'your name', version: '1', patch: route.patch,
    description: 'Delete what you do not change. Generic zones use "mode": "replace"; switch to "add" to keep the built-in lines and add yours.'}, {
    generic: genericToPatches(route), routes: EXAMPLE_ROUTES,
  }) as Record<string, unknown> & {builds?: unknown[]};
}

/** Template with the example build added (the generic part from `packTemplate`). */
export function fullTemplate(route: GenericRoute) {
  return {...packTemplate(route), builds: [EXAMPLE_BUILD]};
}

/** Act ids and zone names of the route, for authors and the MCP `list_zones` tool. */
export function routeZones(route: GenericRoute): {act: string; name: string; zones: {zone: string; areaId?: string; visits: number; town?: boolean}[]}[] {
  return route.acts.map(act => {
    const zones: {zone: string; areaId?: string; visits: number; town?: boolean}[] = [];
    for (const zone of act.zones) {
      const known = zones.find(z => z.zone === zone.zone);
      if (known) known.visits++;
      else zones.push({zone: zone.zone, ...(zone.areaId ? {areaId: zone.areaId} : {}), visits: 1, ...(zone.town ? {town: true} : {})});
    }
    return {act: act.id, name: act.name, zones};
  });
}
