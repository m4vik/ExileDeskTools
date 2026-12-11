/**
 * Which build gem a route gem reward becomes: "{Skill Gem Lv1}" in a zone's steps (genericRoute.json) → the
 * active build's plan action that cuts that uncut gem ("Contagion"). The generic route and the build stay
 * separate files; this is the one place that joins them, so the overlays can show "Skill Gem Lv1 → Contagion"
 * on the route line where the gem is handed out.
 *
 * A plan action links when it consumes an uncut gem (a `kind`, no `from`, not a "when it drops" pick: moves,
 * level-ups and random drops don't), its zone (`rewardZone`, else the point's `zone`) is this zone, the kinds
 * agree and the levels agree when both are stated. Each action is used once, in route order. Pure; used by src/guideSteps.tsx and the tests.
 */
import {zoneMatches} from '../campaignZoneMatch.ts';
import {gemInPiece} from './campaignGemSources.ts';
import type {BuildGemAction, BuildGemPlan} from './schema.ts';
import {isLeagueRewardHint, plainHintText} from './tokens.ts';

/** Actions that wait for a random drop ("When it drops") are not a route reward. */
const RANDOM = /\b(?:when|if) it drops\b|\brandom\b/i;

/** Reward tags of a route line in order, "{...}" with markup kept (as the overlay renderer splits them). */
export const rewardTags = (step: string) => step.match(/\{[^{}]*\}/g) ?? [];

/**
 * For each step of the zone, one entry per reward tag: the build action that cuts the gem it gives, or
 * undefined (not a gem, or the build takes nothing from it).
 */
export function linkGemRewards(zone: string, steps: readonly string[], plan: BuildGemPlan | undefined): (BuildGemAction | undefined)[][] {
  const pool = (plan?.points ?? []).flatMap(point => point.actions
    .filter(action => action.kind && !action.remove && !action.from && !RANDOM.test(action.source) && zoneMatches(action.rewardZone ?? point.zone, zone))
    .map(action => ({action, used: false})));
  return steps.map(step => rewardTags(step).map(tag => {
    if (isLeagueRewardHint(step)) return undefined;
    const gem = gemInPiece(plainHintText(tag.slice(1, -1)));
    if (!gem || !pool.length) return undefined;
    const hit = pool.find(({action, used}) => !used
      && (gem.kind === 'Any' || action.kind === gem.kind)
      && (gem.level === undefined || action.level === undefined || action.level === gem.level));
    if (!hit) return undefined;
    hit.used = true;
    return hit.action;
  }));
}
