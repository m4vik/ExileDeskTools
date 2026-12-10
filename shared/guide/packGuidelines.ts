/**
 * The authoring guideline for guide packs, written for an AI assistant (and people). One text, used by
 * the Builds tab ("Copy AI prompt") and the MCP server (`get_guidelines`). docs/PACK-AUTHORING.md explains
 * the workflow around it in Russian.
 */
import {PACK_FORMAT, routeZones} from './pack.ts';
import {BUILD_FORMAT, type GenericRoute} from './schema.ts';
import {stepHere, type RouteStep} from './position.ts';

export const PACK_GUIDELINES = `# Exile Desk guide pack — authoring rules

You write ONE JSON file in the format "${PACK_FORMAT}" for Exile Desk, a Path of Exile 2 campaign companion.
The app shows hints in bars over the game for the zone the player is in (read from the game's Client.txt).

## Research the build before writing JSON
1. Open the guide and inspect every available campaign variant. Follow linked Path of Building (PoB/PoB2) exports, planner
   pages and leveling notes. Read any PoB export or build file the user supplies. Extract its skill groups and support order,
   weapon and gear sets, passive trees by stage, ascendancy order, and any level, attribute, Spirit or socket requirements.
   If a link or export is inaccessible, use the other available sources and mark any setup you infer as suggested in the act notes.
2. Identify the endgame build's required mechanics and the first campaign stage where each actually works. Cross-check
   the guide and PoB against the target patch notes, a game database such as PoE2DB, and an up-to-date campaign reward guide.
   Check renamed or retiered gems, support compatibility, Uncut Gem levels, weapon bases and acquisition sources. Use the
   guide and PoB for the author's intended setup, and current-patch sources for availability and requirements.
3. If the guide provides a workable leveling route, use it as the starting point. When there is a gap or an early switch looks
   impractical, compare plausible interim setups and transition points. Choose the fastest reliable path for a fresh character
   by default: dependable clear and boss damage, few extra trips, realistic gear and sockets, and minimal reliance on lucky drops.
   Prefer rewards and vendor checks already on the route. Add a detour only when its upgrade is worth the time and explain it in
   the relevant zone note. Follow the user's constraints if they specify trade, twink gear, SSF or a different goal.
4. For every transition, specify the last working setup, the exact requirements to switch, and what to keep using if a gem,
   socket, weapon or attribute is missing. Separate confirmed pickups, optional or random drops, and suggested alternatives.
   Keep the default timer route unless a sourced route change is needed; if you supply one, keep the full sequence the gem plan uses.

For a timer or speedrun route, put the ordered splits in routes[].steps. "zone" is the DESTINATION that triggers
the split. For an unknown destination, leave it "" to split manually. For manual Act 5/6 milestones prefix the name
with "Act 5" or "Act 6". Each route needs a unique name. Pack import adds a preset under Campaign → Route.
In generic.zones, "zone" instead names the place where the player reads the hint. For a confirmed reward,
include text, kind, optional quest name, scope ("optional", "story" or "league"), permanent (boolean) and source URL.
If a reward or destination for 1.0 lacks a source, omit it. Never fabricate Client.txt ids, quest names or values.

## Two layers
- generic: campaign hints for EVERY build (what to do in a zone, rewards, how to read the map). The app
  ships the Acts 1–4 guide and empty Act 5/6 sections. Packs can add or replace hints in any act.
- builds: what changes because of the build (gems, supports, gear, breakpoints, vendor regex, boss tactics).
  A build NEVER repeats generic route steps ("kill the boss, take the waypoint"): the generic layer shows them.

## File shape
{
  "format": "${PACK_FORMAT}",
  "id": "lowercase-id",                 // a-z 0-9 . _ - ; stable: re-importing the same id replaces the pack
  "name": "Human readable name",
  "author": "…", "version": "1", "patch": "1.0.0", "updated": "YYYY-MM-DD", "source": "https://…",
  "description": "one line",
  "routes": [{"name": "My Act 5", "steps": [{"name": "Act 5 · Manual template", "zone": "", "hint": "Split manually."}]}],
  "generic": { "zones": [ ZonePatch, … ] },   // optional
  "builds": [ Build, … ],                      // optional
  "entities": { "kind:slug": Entity, … }       // optional, tooltips for [[kind:slug]] markup
}

ZonePatch: {"act": "act1", "zone": "The Grelwood", "areaId": "G1_4", "visit": 2, "mode": "add" | "replace",
            "steps": ["…"], "cues": ["…"], "rewards": [{"kind": "skill|spirit|resist|ascendancy|life|charm|weapon-set|other", "text": "…"}]}
- "zone" is the English area name EXACTLY as Client.txt writes it (use list_zones / the zone list below).
- "mode": "add" (default) keeps the built-in lines and appends yours; "replace" replaces only the fields you give.
- "visit": towns and hubs are visited several times; 1 = first visit. Leave it out to touch every visit.
- A zone that is not in the route is ADDED at the end of "act" (needed for new acts, e.g. act5/act6). Without "act" it is ignored.
- steps = ordered actions; cues = how to read the map layout; one action per line.

Build ("${BUILD_FORMAT}"; "format" may be left out inside a pack):
{
  "id": "my-build", "name": "…", "className": "Sorceress", "ascendancy": "Stormweaver",
  "author": "…", "source": "https://mobalytics.gg/…", "patch": "1.0.0", "updated": "YYYY-MM-DD",
  "summary": "one line: what the build is and what it needs from the campaign",
  "acts": {"act1": {"summary": "…", "notes": ["…"], "tree": "passive path"}},
  "zones": {"The Riverbank": {"gems": ["Uncut Skill Gem (Lv 1) → Ice Nova"], "notes": ["…"], "regex": [{"label": "…", "regex": "…"}]}},
  "breakpoints": [{"text": "…", "act": "act2", "minLevel": 20, "maxLevel": 29}],
  "vendorRegex": [{"label": "Vendor: …", "regex": "…", "act": "act1", "minLevel": 1, "maxLevel": 14}],
  "vendorChecks": [{"id": "early-weapon", "act": "act1", "zone": "Clearfell Encampment", "minLevel": 6,
                    "title": "Compare weapons", "detail": "Name the bases and relevant mods to look for."}],
  "bosses": [{"boss": "…", "zone": "…", "text": "how THIS build kills it"}],
  "loadouts": [{"label": "Act 1", "act": "act1", "skills": [{"gem": "Ice Nova", "supports": ["…"], "weaponSet": 1, "level": 3}],
                "gear": [{"slot": "Weapon", "item": "…", "level": 1, "mods": ["…"]}]}],
  "gemPlan": {"points": [{"zone": "The Riverbank", "step": "optional route step name",
               "actions": [{"source": "where the gem comes from", "gem": "Ice Nova", "kind": "Skill|Support|Spirit",
                            "target": "skill a support goes into", "level": 1, "minLevel": 4, "replace": "old skill", "from": "skill a support moves from"}]}],
              "drops": {"plans": {"act1": {"Skill": [[1, "Gem", null, "note"]], "Support": [[1, "Gem", "Target"]]}},
                        "targets": {"act1": [["Main skill", "Support 1", "Support 2"]]},
                        "swaps": {"act1": ["what moves where", "what to look for on the weapon"]}}}
}
Campaign acts: act1 through act6. Acts 5 and 6 are empty templates until sourced.
Ignore retired Interlude quests; never move them to these acts just because a level or name is similar.

## Rules
1. Output ONLY the JSON (no comments, no trailing commas). Validate it (MCP validate_pack, or import it in the app) and fix every error.
2. English text. One line = one action. No paragraphs.
3. Zone names and act ids only from the zone list. A zone in "zones"/"gemPlan"/"bosses" is where the player IS when it happens
   (usually where the gem drops or is handed over), not where it is used later.
4. Gems in the order the campaign gives them. Gem lines read "Uncut Skill Gem (Lv 3) → Ice Nova", "Uncut Support Gem → Martial Tempo".
   Every loadout skill has "level" (character level from which it is in the setup). Character level never picks the zone.
5. Preserve the source's campaign variants and support priority. If the source is endgame-only, design a starter setup with
   accessible gems and useful interim links until the main skill is ready. Mark it as a suggested setup in the relevant act summary.
   Verify gem tiers, character and attribute requirements, socket limits, quest rewards and bases for the stated patch.
   If a zone or guaranteed source cannot be verified, keep the pick in drops or the level milestone in breakpoints.
   Use the zone's generic hints as context, not as evidence that a specific gem drops there.
6. Regex: at most 250 characters, in PoE 2 search syntax ("…" groups, | for or, ! for not). Label says what it finds.
7. Do not copy generic steps into a build. Do not invent mechanics. No personal data (account names, tokens).
8. Every build has "source" and "updated". Patch is the game version the source targets.
9. Entity markup in any text: [[npc:renly|Renly]], [[boss:…]], [[item:…]], [[area:…]], [[obj:…]], [[gem:…]]. Optional.

## Turning a mobalytics / Maxroll / PoB build into a pack
1. Passport: name, class, ascendancy, author, source URL, patch, date.
2. Fill one complete loadout per covered act from the researched progression,
   including unchanged links. For a shared Act 4–6 setup, use separate act keys if it is valid in all three. Keep endgame separate.
3. Use gemPlan.points for confirmed acquisitions and route-timed changes. A point's optional step name must match the step played
   in that zone; use it for repeated towns. Keep points in route order. Each socketing action names its target skill. A support move
   has from + target; a support swap has replace + target; a skill swap has replace without target. Keep the same names across the pack.
   In drops.plans, prioritise compatible random picks by act; tier means the Uncut Gem's level, and 0 means upgrade an owned skill.
   Put the full desired links in drops.targets for each covered act, including links carried over. Targets can exist without drop picks.
   Keep optional drops out of the route's planned current links.
4. Act notes (passive path, what to do differently) → acts[...]. Short, per act.
5. Thresholds (skill swaps, resists, spirit) → breakpoints. Shopping advice → vendorChecks, with the exact town, act and minimum
   character level. Name weapon bases or other gear, what mods to compare and when to check again. Use maxLevel if a later
   check supersedes it. An equip requirement is a useful time to check; vendor stock requires separate evidence.
   Add vendorRegex only when a pasteable search helps; it does not create a Vendor task.
6. Boss tips that depend on the build → bosses.
7. Generic campaign advice the guide gives (applies to any build) → generic.zones with "mode": "add", only if it is not already in the route.

## Check the progression before returning the pack
- Replay the plan from the first pickup through every town revisit, skill swap and act boundary. At each step, reconstruct the
  current skills and supports from the actions so far. A skill or support stays until an explicit move or replacement.
  Leave a complete usable setup between milestones and carry unchanged target links into the next act.
- Compare the current links, target links, drop priorities and loadouts. Use one canonical name per gem, make every support's
  target explicit, and check that the planned setup fits the sockets, attributes and Spirit available then. Confirm that skipping
  an optional source or arriving below a breakpoint still leaves a usable setup and tells the player when to retry.
- Match every route-bound action to the zone where the player is standing and to the correct visit. Use exact step names if
  supplied. If a location is unconfirmed, put the advice at a verified level or in drop priorities.
- Run validate_pack when available and fix errors and any warnings that would hide or misplace an action. Keep the pack and
  build IDs stable when correcting an earlier version so an import updates the same build.
`;

/** "Act 1: The Riverbank, Clearfell Encampment (×5), …" — compact, for the AI prompt. */
export function zoneListText(route: GenericRoute): string {
  return routeZones(route).map(act => `${act.act} (${act.name}): ${act.zones.map(z => z.zone + (z.areaId ? ` [${z.areaId}]` : '') + (z.visits > 1 ? ` ×${z.visits}` : '')).join(', ')}`).join('\n');
}

/** Everything an AI chat needs in one paste: rules, the zone list and an example pack. */
export function aiPrompt(route: GenericRoute, example: unknown, task = 'Convert the build I paste next into an Exile Desk guide pack.', steps?: readonly RouteStep[]): string {
  const timer = steps ? stepHere(steps).map((zone, index) => zone && steps[index].name ? `- ${zone} | ${steps[index].name}` : '').filter(Boolean) : [];
  return `${PACK_GUIDELINES}
## Zone list (route ${route.patch})
${zoneListText(route)}
${timer.length ? '\n## Built-in timer steps (current zone | step name, in route order)\n' + timer.join('\n') + '\n' : ''}
## Example pack
${JSON.stringify(example, null, 2)}

## Task
${task}
`;
}
