/**
 * Authoring advice for a build's campaign gem progression and vendor checks: gaps an AI author should
 * fill before saving (missing support/skill priorities, target links without a source, gem levels the
 * act cannot give yet, vendor checks outside a town). Advisory only — the pack stays valid; the MCP
 * `validate_pack` / `add_pack` tools return it next to the validator's warnings.
 */
import {actGemLimits, actLevelSpans} from './campaignGemSources.ts';
import type {BuildGuide, GenericRoute} from './schema.ts';
import type {PackIssue} from './pack.ts';

const CAMPAIGN = ['act1', 'act2', 'act3', 'act4', 'act5', 'act6'];
/** Levels a character may be over or under an act's span before advice fires. */
const SLACK = 3;
const WEAPON_SLOT = /weapon|main.?hand|off.?hand|crossbow|bow|staff|wand|mace|spear|sceptre|quarterstaff/i;

/** Act id of each route zone (first act that has it). */
function zoneActs(route: GenericRoute): Map<string, {act: string; town: boolean}> {
  const map = new Map<string, {act: string; town: boolean}>();
  for (const act of route.acts) for (const zone of act.zones) {
    const key = zone.zone.toLowerCase();
    if (!map.has(key)) map.set(key, {act: act.id, town: !!zone.town});
    else if (zone.town) map.get(key)!.town = true;
  }
  return map;
}

export function buildAdvice(build: BuildGuide, route: GenericRoute, path = '$'): PackIssue[] {
  const out: PackIssue[] = [];
  const add = (at: string, message: string) => out.push({path: path + at, message});
  const zones = zoneActs(route);
  const limits = new Map(actGemLimits(route).map(l => [l.act, l]));
  const spans = new Map(actLevelSpans(route).map(s => [s.act, s]));
  const spanText = (act: string) => {
    const span = spans.get(act);
    return span ? `${span.from}${span.to === undefined ? '+' : '–' + span.to}` : '?';
  };
  const drops = build.gemPlan?.drops;
  const points = build.gemPlan?.points ?? [];
  const actIndex = (act: string | undefined) => act ? CAMPAIGN.indexOf(act) : -1;

  // Acts the build covers: loadouts, act notes or targets.
  const covered = new Set<string>();
  for (const l of build.loadouts ?? []) if (l.act && CAMPAIGN.includes(l.act)) covered.add(l.act);
  for (const act of Object.keys(drops?.targets ?? {})) if (CAMPAIGN.includes(act)) covered.add(act);
  for (const act of Object.keys(build.acts ?? {})) if (CAMPAIGN.includes(act)) covered.add(act);
  const acts = CAMPAIGN.filter(act => covered.has(act));

  // Gems obtained by the end of each act: from route points (by the zone's act) and from drop picks.
  const pointAct = (zone: string) => zones.get(zone.toLowerCase())?.act;
  const obtainedBy = (act: string) => {
    const gems = new Set<string>();
    const until = actIndex(act);
    for (const p of points) {
      const at = actIndex(pointAct(p.zone));
      if (at >= 0 && at <= until) for (const a of p.actions) if (!a.remove && !a.from) gems.add(a.gem);
    }
    for (const [planAct, plan] of Object.entries(drops?.plans ?? {})) {
      if (actIndex(planAct) > until) continue;
      for (const pick of [...(plan.Skill ?? []), ...(plan.Support ?? [])]) gems.add(pick[1]);
    }
    return gems;
  };
  // A gem the act notes explain (ascendancy skill, unique item, "bank a Spirit gem for …") has a stated source.
  const explainedBy = (act: string) => {
    const until = actIndex(act);
    return Object.entries(build.acts ?? {}).filter(([a]) => actIndex(a) >= 0 && actIndex(a) <= until)
      .flatMap(([, notes]) => [notes.summary ?? '', ...(notes.notes ?? [])]).join('\n').toLowerCase();
  };

  if (build.gemPlan && !points.length && acts.length) add('.gemPlan.points', 'is empty: list the guaranteed pickups (quest rewards, fixed chests, bosses) per zone so CURRENT LINKS can be built. Call get_campaign_gem_sources.');
  if (!build.gemPlan && acts.length) add('.gemPlan', 'is missing: add points (guaranteed pickups per zone) and drops (targets, support and skill priorities per act).');

  for (const act of acts) {
    const limit = limits.get(act);
    const targets = drops?.targets?.[act];
    const plan = drops?.plans?.[act];
    if (drops && !targets?.length) add(`.gemPlan.drops.targets.${act}`, `is missing: give the full links the player should have by the end of ${act}, including links carried over.`);
    const targetSupports = new Set((targets ?? []).flatMap(row => row.slice(1)));
    if (drops && targetSupports.size && !plan?.Support?.length) add(`.gemPlan.drops.plans.${act}.Support`, `is missing: order the supports by priority (first = take first) with the skill each goes into.`);
    if (drops && targets?.length && !plan?.Skill?.length) add(`.gemPlan.drops.plans.${act}.Skill`, `is missing: say which skills to cut or level up first when an Uncut Skill Gem drops (tier 0 = upgrade an owned skill).`);
    if (targets?.length) {
      const have = obtainedBy(act);
      const notes = explainedBy(act);
      targets.forEach((row, i) => row.forEach((gem, j) => {
        if (!have.has(gem) && !notes.includes(gem.toLowerCase())) add(`.gemPlan.drops.targets.${act}[${i}][${j}]`, `"${gem}" has no source by the end of ${act}: add a gemPlan point (guaranteed) or a drops.plans pick, or explain the source (ascendancy, unique) in acts.${act}.notes.`);
      }));
    }
    const skillsHere = new Set((targets ?? []).map(row => row[0]));
    for (const l of build.loadouts ?? []) if (l.act === act) for (const s of l.skills) skillsHere.add(s.gem);
    (['Skill', 'Support'] as const).forEach(kind => plan?.[kind]?.forEach((pick, i) => {
      const at = `.gemPlan.drops.plans.${act}.${kind}[${i}]`;
      const [tier, gem, target] = pick;
      if (kind === 'Support' && !target) add(at + '[2]', `name the skill "${gem}" goes into.`);
      else if (kind === 'Support' && target && skillsHere.size && !skillsHere.has(target)) add(at + '[2]', `"${target}" is not a skill in ${act}'s targets or loadout.`);
      if (kind === 'Skill' && limit?.maxSkillLevel && tier > limit.maxSkillLevel) add(at + '[0]', `Lv ${tier} is above what ${act} gives (usable up to Lv ${limit.maxSkillLevel}); move it to a later act or use tier 0 to upgrade.`);
      if (kind === 'Support' && limit?.maxSupportTier && tier > limit.maxSupportTier) add(at + '[0]', `tier ${tier} supports do not drop in ${act} yet (up to tier ${limit.maxSupportTier}); move it to a later act.`);
    }));
  }

  // A guide split by level ranges must still give every act between the first and last covered one a setup.
  if (acts.length > 1) {
    for (const act of CAMPAIGN.slice(actIndex(acts[0]) + 1, actIndex(acts[acts.length - 1]))) {
      if (!covered.has(act)) add(`.gemPlan.drops.targets.${act}`, `${act} lies between covered acts but has no targets, loadout or notes: map the source stage active at the end of ${act} (character levels ${spanText(act)}) to it, or carry the previous act's links forward.`);
    }
  }

  // A level above the act's span never happens in that act (lower levels are fine: carried skills, early checks).
  const outside = (act: string | undefined, level: number | undefined) => {
    const span = act ? spans.get(act) : undefined;
    return !!span && typeof level === 'number' && span.to !== undefined && level > span.to + SLACK;
  };
  build.loadouts?.forEach((l, i) => l.skills.forEach((s, j) => {
    if (outside(l.act, s.level)) add(`.loadouts[${i}].skills[${j}].level`, `character level ${s.level} is after ${l.act} (levels ${spanText(l.act!)}): put the skill in the loadout of the act that level falls in.`);
  }));
  build.breakpoints?.forEach((b, i) => {
    if (outside(b.act, b.minLevel)) add(`.breakpoints[${i}].minLevel`, `level ${b.minLevel} is after ${b.act} (levels ${spanText(b.act!)}): the hint would never show. Use the act that level falls in.`);
  });
  build.vendorChecks?.forEach((c, i) => {
    if (outside(c.act, c.minLevel)) add(`.vendorChecks[${i}].minLevel`, `level ${c.minLevel} is after ${c.act} (levels ${spanText(c.act)}): move the check to the town of the act that level falls in.`);
  });

  points.forEach((p, i) => {
    const act = pointAct(p.zone);
    const limit = act ? limits.get(act) : undefined;
    p.actions.forEach((a, j) => {
      const at = `.gemPlan.points[${i}].actions[${j}]`;
      if (!a.kind && !a.remove) add(at + '.kind', 'set "Skill", "Support" or "Spirit" so the gem gets the right icon and readiness.');
      if (a.kind !== 'Support' && limit?.maxSkillLevel && a.level && a.level > limit.maxSkillLevel) add(at + '.level', `Lv ${a.level} in ${act} is above the gems this act gives (up to Lv ${limit.maxSkillLevel}).`);
      if (a.kind === 'Support' && limit?.maxSupportTier && a.level && a.level > limit.maxSupportTier) add(at + '.level', `tier ${a.level} support in ${act}: those drop later (up to tier ${limit.maxSupportTier} here).`);
      if (!a.source) add(at + '.source', a.remove || a.from ? 'say when to change the links.' : 'say where the gem comes from (boss, chest, NPC, "When it drops").');
    });
  });

  const weapon = (build.loadouts ?? []).some(l => l.gear.some(g => WEAPON_SLOT.test(g.slot) || WEAPON_SLOT.test(g.item)));
  if (acts.length && !build.vendorChecks?.length) add('.vendorChecks', `is empty: add build-specific shopping checks (${weapon ? 'the weapon bases the build uses' : 'weapon base, +skill-level or movement speed items'}) with town, act and character level.`);
  build.vendorChecks?.forEach((check, i) => {
    const zone = zones.get(check.zone.toLowerCase());
    if (zone && !zone.town) add(`.vendorChecks[${i}].zone`, `"${check.zone}" is not a town; vendor checks fire where vendors are (the act's town or hub).`);
    if (zone && zone.act !== check.act) add(`.vendorChecks[${i}].act`, `"${check.zone}" is in ${zone.act}, not ${check.act}.`);
  });
  return out;
}
