/**
 * The authoring guideline for guide packs, written for an AI assistant (and people). One text, used by
 * the Builds tab ("Copy AI prompt") and the MCP server (`get_guidelines`). docs/PACK-AUTHORING.md explains
 * the workflow around it in Russian.
 */
import {PACK_FORMAT, routeZones} from './pack.ts';
import {BUILD_FORMAT, type GenericRoute} from './schema.ts';

export const PACK_GUIDELINES = `# Exile Desk guide pack — authoring rules

You write ONE JSON file in the format "${PACK_FORMAT}" for Exile Desk, a Path of Exile 2 campaign companion.
The app shows hints in bars over the game for the zone the player is in (read from the game's Client.txt).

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
5. Facts only from the source. If the source does not say where something is obtained, write "by level" and do not guess a zone.
   List anything unverified in your reply, not in the file.
6. Regex: at most 250 characters, in PoE 2 search syntax ("…" groups, | for or, ! for not). Label says what it finds.
7. Do not copy generic steps into a build. Do not invent mechanics. No personal data (account names, tokens).
8. Every build has "source" and "updated". Patch is the game version the source targets.
9. Entity markup in any text: [[npc:renly|Renly]], [[boss:…]], [[item:…]], [[area:…]], [[obj:…]], [[gem:…]]. Optional.

## Turning a mobalytics / Maxroll / PoB build into a pack
1. Passport: name, class, ascendancy, author, source URL, patch, date.
2. Variants: each "Act N" / "Campaign" / "Early endgame" tab → one loadouts[] entry (skills with supports and level, gear with mods).
3. Gem priority / leveling section → gemPlan.points along the route (zone = where the player is), drops per act if the guide ranks random drops.
4. Act notes (passive path, what to do differently) → acts[...]. Short, per act.
5. Thresholds (weapon swap levels, resist caps, spirit) → breakpoints. Vendor checks → vendorRegex.
6. Boss tips that depend on the build → bosses.
7. Generic campaign advice the guide gives (applies to any build) → generic.zones with "mode": "add", only if it is not already in the route.
`;

/** "Act 1: The Riverbank, Clearfell Encampment (×5), …" — compact, for the AI prompt. */
export function zoneListText(route: GenericRoute): string {
  return routeZones(route).map(act => `${act.act} (${act.name}): ${act.zones.map(z => z.zone + (z.areaId ? ` [${z.areaId}]` : '') + (z.visits > 1 ? ` ×${z.visits}` : '')).join(', ')}`).join('\n');
}

/** Everything an AI chat needs in one paste: rules, the zone list and an example pack. */
export function aiPrompt(route: GenericRoute, example: unknown, task = 'Convert the build I paste next into an Exile Desk guide pack.'): string {
  return `${PACK_GUIDELINES}
## Zone list (route ${route.patch})
${zoneListText(route)}

## Example pack
${JSON.stringify(example, null, 2)}

## Task
${task}
`;
}
