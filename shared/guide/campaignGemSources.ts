/**
 * Guaranteed campaign gem sources and per-act gem level limits, derived from the built-in route
 * (`genericRoute.json`) and the area levels. Used by the authoring prompt (packGuidelines.ts), the MCP
 * `get_campaign_gem_sources` tool and the build advice checks (buildAdvice.ts). Pure and data-driven:
 * when the route gains a reward tag, the table follows.
 */
import areaLevels from '../campaignAreaLevels.json' with {type: 'json'};
import {gemLevelRequirement} from './position.ts';
import type {GenericRoute} from './schema.ts';
import {isLeagueRewardHint, plainHintText} from './tokens.ts';

export type GemSourceKind = 'Skill' | 'Support' | 'Spirit' | 'Any';

export type CampaignGemSource = {
  act: string;
  zone: string;
  kind: GemSourceKind;
  /** Uncut gem level (support tier), when the route states it. */
  level?: number;
  /** Optional side content (still guaranteed when done); false for story steps. */
  optional: boolean;
  /** The route line without markup. */
  text: string;
};

export type ActGemLimits = {
  act: string;
  /** Lowest and highest area level of the act's zones, when known. */
  areaLevels?: [number, number];
  /** Highest Uncut Skill/Spirit gem level a character can use by the end of the act (requirement ≤ the act's top area level). */
  maxSkillLevel?: number;
  /** Highest support tier the act's guaranteed sources or usual drops give (heuristic, see SUPPORT_TIER_CAP). */
  maxSupportTier?: number;
};

/** Support tiers that start dropping per act: Act 2 gives the first Lv 2 supports, Act 4 the first Lv 4. */
const SUPPORT_TIER_CAP: Record<string, number> = {act1: 1, act2: 2, act3: 3, act4: 4};

const LEVELS = areaLevels as Record<string, number>;

/** One gem mention: "Skill Gem Lv3", "Tier 4 Support Gem", "Support Gem 1", "Uncut Gem Lv11 (Skill / Spirit / Support)". */
export function gemInPiece(piece: string): {kind: GemSourceKind; level?: number} | null {
  if (!/\bgems?\b/i.test(piece)) return null;
  const kinds = [...new Set([...piece.matchAll(/\b(skill|support|spirit)\b/gi)].map(m => m[1].toLowerCase()))];
  const kind: GemSourceKind = kinds.length === 1 ? (kinds[0][0].toUpperCase() + kinds[0].slice(1)) as GemSourceKind : 'Any';
  const level = Number((/(?:\blv\.?l?|\blevel|\btier)\s*(\d+)/i.exec(piece) ?? /\bgems?\s+(\d+)\b/i.exec(piece))?.[1]) || undefined;
  return {kind, ...(level ? {level} : {})};
}

/** Gem rewards stated in a route line: reward tags in braces, or the sentence of a tip. */
function gemsInLine(line: string): {kind: GemSourceKind; level?: number}[] {
  const plain = plainHintText(line);
  const tags = [...plain.matchAll(/{([^{}]+)}/g)].map(m => m[1]).filter(tag => /\bgems?\b/i.test(tag));
  const parts = tags.length ? tags : [plain.replace(/\+\s*a permanent.*$/i, '')];
  const out: {kind: GemSourceKind; level?: number}[] = [];
  for (const part of parts) {
    // "Skill + Support Gem" names two gems; "4 rares + Support Gem Lv2" names one.
    const pieces = /^\s*(skill|support|spirit)\s*\+/i.test(part) ? part.split('+').map((p, i, all) => i < all.length - 1 ? p + ' Gem' : p) : part.split('+');
    for (const piece of pieces) {
    const gem = gemInPiece(piece);
      if (gem) out.push(gem);
    }
  }
  return out;
}

/** Tips count when they name a handed-over or story gem, not when they speculate ("Druid class only?"). */
const TIP_SOURCE = /\buncut\b|\btalk to\b|^tip:\s*drops\b/i;

/** Every gem reward the built-in route names, in route order. */
export function campaignGemSources(route: GenericRoute): CampaignGemSource[] {
  const out: CampaignGemSource[] = [];
  for (const act of route.acts) for (const zone of act.zones) {
    for (const line of zone.steps) {
      if (isLeagueRewardHint(line)) continue;
      const tip = /^\s*tip:/i.test(line);
      if (!/\bgems?\b/i.test(line) || (tip && !TIP_SOURCE.test(line.trim()))) continue;
      for (const gem of gemsInLine(line)) {
        out.push({act: act.id, zone: zone.zone, ...gem, optional: /^\s*\(optional\)/i.test(line), text: plainHintText(line).trim()});
      }
    }
  }
  return out;
}

/** Area level range and gem level limits for each act of the route. */
export function actGemLimits(route: GenericRoute): ActGemLimits[] {
  return route.acts.map(act => {
    const levels = act.zones.map(z => LEVELS[z.zone] ?? (typeof z.areaLevel === 'number' ? z.areaLevel : undefined)).filter((n): n is number => typeof n === 'number');
    const limits: ActGemLimits = {act: act.id};
    if (levels.length) {
      const top = Math.max(...levels);
      limits.areaLevels = [Math.min(...levels), top];
      let level = 1;
      while ((gemLevelRequirement(level + 1) ?? Infinity) <= top) level++;
      limits.maxSkillLevel = level;
    }
    if (SUPPORT_TIER_CAP[act.id]) limits.maxSupportTier = SUPPORT_TIER_CAP[act.id];
    return limits;
  });
}

export type ActLevelSpan = {act: string; from: number; to?: number};

/**
 * Character levels each act usually covers, from its area levels: an act runs from just above the previous act's top
 * area level to its own top. The first act without area data starts after the last known one and is open-ended (Acts
 * 5–6 until the route has them). Used to map a guide's level ranges ("lvl 6-14", "~Lvl 35") to acts.
 */
export function actLevelSpans(route: GenericRoute): ActLevelSpan[] {
  const spans: ActLevelSpan[] = [];
  let next = 1;
  let open = false;
  for (const limit of actGemLimits(route)) {
    if (limit.areaLevels) {
      const to = Math.max(limit.areaLevels[1], next);
      spans.push({act: limit.act, from: next, to});
      next = to + 1;
    } else if (!open) {
      spans.push({act: limit.act, from: next});
      open = true;
    }
  }
  return spans;
}

/** The act a character level usually falls in (see actLevelSpans). */
export function actForLevel(route: GenericRoute, level: number): string | undefined {
  return actLevelSpans(route).find(span => level >= span.from && (span.to === undefined || level <= span.to))?.act;
}

/** "act1 1–15, act2 16–31, …, act5 54+": the prompt line. */
export function actLevelSpansText(route: GenericRoute): string {
  return actLevelSpans(route).map(span => `${span.act} ${span.from}${span.to === undefined ? '+' : '–' + span.to}`).join(', ');
}

/** Uncut gem level → character level to use it, for the prompt. */
export function gemRequirementTable(max = 13): string {
  return Array.from({length: max}, (_, i) => `Lv ${i + 1} → char ${gemLevelRequirement(i + 1)}`).join(', ');
}

/** The prompt section: guaranteed gem sources per act and the level limits. */
export function campaignGemSourcesText(route: GenericRoute): string {
  const sources = campaignGemSources(route);
  const limits = actGemLimits(route);
  const lines: string[] = [];
  for (const act of route.acts) {
    const here = sources.filter(s => s.act === act.id);
    const limit = limits.find(l => l.act === act.id);
    const head = [`${act.id} (${act.name})`];
    if (limit?.areaLevels) head.push(`area levels ${limit.areaLevels[0]}–${limit.areaLevels[1]}`);
    if (limit?.maxSkillLevel) head.push(`skill gems usable up to Lv ${limit.maxSkillLevel}`);
    if (limit?.maxSupportTier) head.push(`supports up to tier ${limit.maxSupportTier}`);
    lines.push(head.join(' · ') + (here.length ? '' : ' · no confirmed gem sources in the route yet'));
    for (const s of here) lines.push(`- ${s.zone}: ${s.kind === 'Any' ? 'Gem' : s.kind}${s.level ? ' Lv ' + s.level : ''}${s.optional ? ' (optional)' : ''} — ${s.text}`);
  }
  return `Character level → act (from area levels; allow ±2 for over- or under-levelling; the last act is open-ended until the route has later acts): ${actLevelSpansText(route)}.
Uncut gem level → character level: ${gemRequirementTable()}.\n${lines.join('\n')}`;
}
