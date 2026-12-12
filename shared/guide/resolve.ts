import {zoneMatches} from '../campaignZoneMatch.ts';
import type {
  BuildGuide, BuildZoneNotes, GenericRoute, GuideAct, GuideActId, Hint, RegexEntry, ZoneGuide,
} from './schema.ts';

/** A route entry matches by its area id ("G1_2") or its name. */
export function matchesEntry(entry: {zone?: string; areaId?: string}, zone: string): boolean {
  const observed = zone.trim();
  if (!observed) return false;
  if (entry.areaId && entry.areaId.toLowerCase() === observed.toLowerCase()) return true;
  return !!entry.zone && zoneMatches(entry.zone, observed);
}

export type ZoneLocation = {act: GuideAct; zone: ZoneGuide; actIndex: number; zoneIndex: number};

/**
 * The route entry for a zone. Towns and hub zones are visited many times, so `after` (the previous
 * location) picks the visit that follows it; without a match the first visit wins.
 */
export function locateZone(route: GenericRoute | null | undefined, zone: string, after?: ZoneLocation): ZoneLocation | undefined {
  if (!route || !zone.trim()) return undefined;
  const all: ZoneLocation[] = [];
  route.acts.forEach((act, actIndex) => act.zones.forEach((entry, zoneIndex) => {
    if (matchesEntry(entry, zone)) all.push({act, zone: entry, actIndex, zoneIndex});
  }));
  if (!all.length) return undefined;
  if (after) {
    const order = (l: ZoneLocation) => l.actIndex * 10_000 + l.zoneIndex;
    const from = order(after);
    const forward = all.find(location => order(location) > from);
    if (forward) return forward;
  }
  return all[0];
}

/** What the campaign position knows about a visit: where the player goes next and where they came from. */
export type VisitContext = {
  /** Destination of the current route step (the zone the player heads to from here). */
  next?: string;
  /** Zones played before this one, oldest first (the position's `stepHere` up to the step). */
  history?: readonly string[];
};

/**
 * The route entry for the visit the player is on now. Towns and hubs appear many times on the route
 * (the Ardura Caravan seven times in Act 2), so the zone name alone always found the first visit and
 * the town showed its opening hints for the whole act. This picks the visit whose following entries
 * (up to the next visit of the same zone) contain the next destination, and whose preceding entries
 * contain the zone the player came from. Without context it behaves like `locateZone`.
 *
 * When the context fits no visit (the player's route returns to town more often than the generic route
 * does), nothing is returned: the caller then shows the route step's own instruction for this stop
 * instead of an earlier visit's stale turn-ins.
 */
export function locateVisit(route: GenericRoute | null | undefined, zone: string, context: VisitContext = {}): ZoneLocation | undefined {
  const flat = flattenRoute(route);
  const at = flat.map((l, i) => matchesEntry(l.zone, zone) ? i : -1).filter(i => i >= 0);
  if (at.length <= 1) return at.length ? flat[at[0]] : undefined;
  const history = (context.history ?? []).filter(z => !!z.trim());
  const came = [...history].reverse().find(z => !zoneMatches(z, zone) && !matchesEntry({zone}, z));
  const seen = (entry: ZoneGuide) => history.some(z => matchesEntry(entry, z));
  const next = context.next?.trim();
  if (!next && !came) return flat[at[0]];
  let best = -1, bestScore = -Infinity;
  at.forEach((index, k) => {
    // The stretch of route between this visit and the next one of the same zone, both ways.
    const ahead = flat.slice(index + 1, at[k + 1] ?? Math.min(flat.length, index + 6)).slice(0, 5);
    const behind = flat.slice(k ? at[k - 1] + 1 : Math.max(0, index - 5), index).slice(-5);
    const leads = next ? ahead.findIndex(l => matchesEntry(l.zone, next)) : -1;
    const from = came ? behind.findIndex(l => matchesEntry(l.zone, came)) : -1;
    if (leads < 0 && from < 0) return;
    // Straight to the next destination or straight from the last zone counts most.
    let score = (leads === 0 ? 4 : leads > 0 ? 3 : 0) + (from === behind.length - 1 ? 4 : from >= 0 ? 3 : 0);
    // Visits whose road ahead is still unplayed fit better than ones already behind the player…
    if (history.length && ahead.length) score += (ahead.filter(l => !seen(l.zone)).length / ahead.length) * 0.9;
    // …and a visit that comes after zones the player has not played yet is still in the future.
    if (history.length && behind.length) score -= (behind.filter(l => !seen(l.zone)).length / behind.length) * 2;
    if (score > bestScore) {best = index; bestScore = score;}
  });
  return best < 0 ? undefined : flat[best];
}

/** The next route entry after a location (crosses act boundaries). */
export function nextZone(route: GenericRoute, at: ZoneLocation): ZoneLocation | undefined {
  // In Oriath and the dreams, list order includes detours that aren't the next story stop.
  if (at.act.id === 'act5' || at.act.id === 'act6') {
    const destination = at.zone.next || (['G6_2', 'G6_3', 'G6_4'].includes(at.zone.areaId ?? '') ? 'G6_1' : '');
    return destination ? locateZone(route, destination) : undefined;
  }
  const act = route.acts[at.actIndex];
  if (at.zoneIndex + 1 < act.zones.length) return {act, zone: act.zones[at.zoneIndex + 1], actIndex: at.actIndex, zoneIndex: at.zoneIndex + 1};
  for (let a = at.actIndex + 1; a < route.acts.length; a++) {
    if (route.acts[a].zones.length) return {act: route.acts[a], zone: route.acts[a].zones[0], actIndex: a, zoneIndex: 0};
  }
  return undefined;
}

/** Every zone of the route in order, for manual act/zone switching. */
export function flattenRoute(route: GenericRoute | null | undefined): ZoneLocation[] {
  if (!route) return [];
  return route.acts.flatMap((act, actIndex) => act.zones.map((zone, zoneIndex) => ({act, zone, actIndex, zoneIndex})));
}

export function inLevelRange(entry: {minLevel?: number; maxLevel?: number}, level: number | null | undefined): boolean {
  if (level == null) return entry.minLevel === undefined || entry.minLevel <= 1;
  return (entry.minLevel ?? 0) <= level && level <= (entry.maxLevel ?? Infinity);
}

/** Unchecked, build-specific shopping advice for the town the character is visiting. */
export function buildVendorChecksFor(build: BuildGuide | null | undefined, zone: string, act: GuideActId, level: number | null | undefined, done: readonly string[], options: {anyZone?: boolean} = {}) {
  if (!build) return [];
  return (build.vendorChecks ?? [])
    .filter(check => check.act === act && (options.anyZone || zoneMatches(check.zone, zone)) &&
      (level == null || level <= (check.maxLevel ?? Infinity)))
    .map(check => ({...check, id: JSON.stringify([build.id, check.id]), ready: inLevelRange(check, level)}))
    .filter(check => !done.includes(check.id))
    .sort((a, b) => a.minLevel - b.minLevel);
}

/** Build notes recorded for a zone. Several keys may match (an id and a name); they are merged. */
export function buildZoneNotes(build: BuildGuide | null | undefined, zone: string): BuildZoneNotes {
  const out: Required<BuildZoneNotes> = {gems: [], notes: [], regex: []};
  if (!build?.zones || !zone) return out;
  for (const [key, notes] of Object.entries(build.zones)) {
    if (!zoneMatches(key, zone)) continue;
    out.gems.push(...(notes.gems ?? []));
    out.notes.push(...(notes.notes ?? []));
    out.regex.push(...(notes.regex ?? []));
  }
  return out;
}

export type HintRequest = {
  zone: string;
  /**
   * Zone the build layer reads (`zones[...]` notes, bosses): the campaign position's `here`. Defaults to
   * `zone`. Generic lines always follow `zone`, the zone being shown.
   */
  buildZone?: string;
  level?: number | null;
  /** Act of the zone when known (from the route or the tracker). */
  act?: GuideActId;
  route?: GenericRoute | null;
  build?: BuildGuide | null;
  /** Generic lines from another source (the Exile-UI guide) used when the route has none for this zone. */
  fallbackGeneric?: readonly string[];
  /**
   * The route visit already worked out by the caller (`locateVisit`). Present but undefined: no visit fits,
   * the fallback lines apply. Absent: the zone's first visit.
   */
  location?: ZoneLocation;
};

const sameRegex = (a: RegexEntry, b: RegexEntry) => a.regex === b.regex;

/**
 * Generic + Build hints for the zone the player is in. Generic is always there (route steps, else the
 * fallback lines); build hints are added under it when a build is active, never instead of it.
 */
export function zoneHints(request: HintRequest): Hint[] {
  const {zone, level, build} = request;
  // An explicit `location: undefined` means "no fitting visit": use the fallback lines, not the first visit.
  const location = 'location' in request ? request.location : locateZone(request.route, zone);
  const act = request.act ?? location?.act.id;
  const hints: Hint[] = [];

  const steps = location?.zone.steps.length ? location.zone.steps : request.fallbackGeneric ?? [];
  for (const text of steps) {
    // Route files mix guide notes into the steps ("Tip: …", "Warning: …"); they belong with the tips.
    const note = /^(?:Tip|Warning|Note):\s*/i.exec(text);
    hints.push(note ? {layer: 'generic', kind: 'note', text: text.slice(note[0].length)} : {layer: 'generic', kind: 'step', text});
  }
  for (const reward of location?.zone.rewards ?? []) {
    const labels = [reward.scope, reward.permanent ? 'permanent' : undefined].filter(Boolean).join(' · ');
    hints.push({layer: 'generic', kind: 'reward', text: [reward.quest, reward.text, labels].filter(Boolean).join(' · ')});
  }
  for (const cue of location?.zone.cues ?? []) hints.push({layer: 'generic', kind: 'note', text: cue});

  if (!build) return hints;
  const at = request.buildZone || zone;
  const notes = buildZoneNotes(build, at);
  for (const text of notes.gems ?? []) hints.push({layer: 'build', kind: 'gem', text});
  for (const text of notes.notes ?? []) hints.push({layer: 'build', kind: 'note', text});
  for (const boss of build.bosses ?? []) {
    if (boss.zone && zoneMatches(boss.zone, at)) hints.push({layer: 'build', kind: 'boss', text: `${boss.boss}: ${boss.text}`});
  }
  for (const point of build.breakpoints ?? []) {
    if ((!point.act || point.act === act) && inLevelRange(point, level) && (point.act || point.minLevel !== undefined)) {
      hints.push({layer: 'build', kind: 'breakpoint', text: point.text});
    }
  }
  const regex: RegexEntry[] = [...(notes.regex ?? [])];
  for (const entry of build.vendorRegex ?? []) {
    if ((!entry.act || entry.act === act) && inLevelRange(entry, level) && !regex.some(other => sameRegex(other, entry))) regex.push(entry);
  }
  for (const entry of regex.slice(0, 3)) hints.push({layer: 'build', kind: 'regex', text: entry.label, regex: entry.regex});
  return hints;
}

/** Act notes of the active build for an act (the "stage" card). */
export function buildActNotes(build: BuildGuide | null | undefined, act: GuideActId | undefined) {
  if (!build?.acts || !act) return undefined;
  return build.acts[act] ?? Object.entries(build.acts).find(([key]) => key.toLowerCase() === act.toLowerCase())?.[1];
}

/** The campaign act a variant label names ("Act 2" → act2, "Interlude" → interlude). Endgame labels name none. */
export function actOfLoadoutLabel(label: string): string | undefined {
  const text = label.trim().toLowerCase();
  const act = /^act\s*(\d)\b/.exec(text);
  if (act) return 'act' + act[1];
  if (/^interlude/.test(text)) return 'interlude';
  return undefined;
}

/**
 * The planner variant (skill links and gear) for a campaign act, if the build has one. An explicit
 * `act` on the variant wins; otherwise its label is read. Endgame variants match no act.
 */
export function loadoutForAct(build: BuildGuide | null | undefined, act: string | undefined) {
  if (!build?.loadouts || !act) return undefined;
  return build.loadouts.find(variant => (variant.act ?? actOfLoadoutLabel(variant.label)) === act);
}

/**
 * Every regex the build wants for a zone: the zone's own first, then the build-wide ones that apply
 * to the act and level. Same order and rules as the info bars, without the three-line cap.
 */
export function buildRegexesFor(build: BuildGuide | null | undefined, zone: string, act?: GuideActId, level?: number | null): RegexEntry[] {
  if (!build) return [];
  const out: RegexEntry[] = [...(buildZoneNotes(build, zone).regex ?? [])];
  for (const entry of build.vendorRegex ?? []) {
    if ((!entry.act || entry.act === act) && inLevelRange(entry, level) && !out.some(other => sameRegex(other, entry))) out.push(entry);
  }
  return out;
}

