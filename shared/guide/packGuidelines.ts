/**
 * The authoring guideline for guide packs, written for an AI assistant (and people). One text, used by
 * the Builds tab ("Copy AI prompt") and the MCP server (`get_guidelines`). docs/PACK-AUTHORING.md explains
 * the workflow around it in Russian.
 */
import {PACK_FORMAT, routeZones} from './pack.ts';
import {BUILD_FORMAT, type GenericRoute} from './schema.ts';
import {stepHere, type RouteStep} from './position.ts';
import {campaignGemSourcesText} from './campaignGemSources.ts';

export const PACK_GUIDELINES = `# Exile Desk guide pack — authoring rules

You write ONE JSON file in the format "${PACK_FORMAT}" for Exile Desk, a Path of Exile 2 campaign companion.
The app shows hints in bars over the game for the zone the player is in (read from the game's Client.txt).

## Fidelity: the user's build is the specification (highest priority)
- Keep the source's class, ascendancy and ascendancy order, weapon type, main skills, core links and support choices,
  passive direction, and the author's leveling skills and transition points. Use the author's gem names and order.
- Do NOT redesign, restyle or "optimise" the build. Do not replace a skill, support, weapon type or ascendancy with one you
  prefer, and do not add skills the source does not use. Two exceptions only: an interim setup where the source has no
  leveling plan or the gem is not available yet, and a gem that no longer exists in the target patch. Mark both in the act
  notes: "Suggested: …" for an interim setup, "Changed from source: X → Y (reason)" for a replacement.
- Fill GAPS only: missing gem pickup order, missing support or skill priorities, missing per-act links, missing vendor checks.
  Fill them by reasoning from the build's own skills and public, current-patch information (patch notes, PoE2DB, leveling
  guides for the same skills), not by inventing a different build. Example: a Mercenary build whose source starts with
  Fragmentation Rounds takes it from the first Uncut Skill Gem, takes Permafrost Bolts as the next skill gem, puts the first
  supports into the main damage skill, and only then adds utility.
- When the source and your judgement disagree, follow the source and note the concern in the act notes.
- One build, one author. If the user names a priority build, use its campaign branch, class, ascendancy, weapon, core skills
  and transitions as the baseline. Otherwise select one main source and explain the choice. Use the other links for compatible
  gap-fills (pickup order, routing, vendor checks, regex, gear or utility tips) and patch verification. Mark each gap-fill
  "Suggested:" and cite its source. Discard conflicting setups and leave the main author's confirmed groups intact.
- When the source has per-act variants (tabs "Act 1"…"Act 4"), each act's targets and loadout ARE that tab's skill groups:
  the same gems, supports and order. Other layouts (level ranges, level snapshots, grouped acts, one "Leveling" tab) are
  mapped to acts by "Source structure → acts" below. Endgame tabs ("Step 1", "Endgame", "Day N", "Early Endgame") never
  become campaign targets. A later announcement by the author ("I AM CHANGING THE SWAP…", an update note) overrides older
  text in the same guide. If the text and the tab's gem list disagree, follow the gem list and note the mismatch, unless the
  text says the gem was removed or renamed in the target patch: then the text wins ("Changed from source").
- Respect the source's constraints: SSF, "not viable at league start", twink or trade-only gear. Do not assume trade or twink
  gear the source does not assume; when the leveling plan depends on it, say so in the act 1 summary.
- Weapon sets and boss swaps are part of the build: put each group's set in loadouts[].skills[].weaponSet, and a swap done
  before bosses in acts[act].notes, gemPlan.drops.swaps[act] and the act's bosses. Never invent targets for them.
- Target patch: the app's route patch (see "Zone list (route …)"). Keep the source's gem names unless the gem was renamed
  or removed in the target patch; then use the new name and add "Changed from source: Old → New (renamed in X)". Known 1.0
  renames: Mirage Archer → Projected Mirage, Galvanic Shards → Shockburst Shards, Shockburst Rounds → Galvanic Rounds.
- Acts the source does not cover get no invented setup: leave them out, or one "Suggested: keep the Act N links" note.

## Source structure → acts (decide this before writing JSON)
Build guides split leveling in different ways. Read EVERY stage tab (the default-selected tab is often endgame, and tabs can
be in reverse order), put the campaign stages in level order, then map them to acts with the "Character level → act" line in
the gem sources section at the end. The source's own act labels win over that table.
- Act tab ("Act 2"): that act's targets and loadout.
- Grouped acts ("Act 2 / 3", "Level 14-51 (Act 2, 3, 4)", "Rest of Campaign"): the tab is the target of the LAST act it covers.
  Earlier acts get the subset of its groups that the act's gem sources and level limits allow, in the source's priority
  order, marked "Suggested: interim links from the source's Act 2–3 tab".
- Level range ("lvl 6-14", "Lvl 1-23"): it applies to every act it overlaps. An act's target is the range active at the act's
  END (the range containing the act's top level). A range that starts mid-act is a mid-act switch: put the new links on the
  gemPlan point where its gem is received, or a breakpoint at the range's first level.
- Level snapshot ("~Lvl 13", "~Lvl 20 Kelari Swap"): the setup from that level until the next snapshot. An act's target is the
  last snapshot at or below the act's top level (+2 for over-levelling). A named event ("Kelari Swap", "Respec at 36") is a
  breakpoint at that level.
- "Act 4 and Beyond", "ACT 4 - Endgame", "Level 52+ (Act 5/6)": use only what the campaign can give by then (gem level and
  support tier limits); the rest is endgame and is left out.
- Alternatives for the same levels ("Level 1-22 (Maces)" / "(Swords)"): follow the branch the next stage continues, or the
  one the user asked for. Name the other in one act note ("Alternative in the source: …"). Never merge both.
- A single "Leveling" tab, or no leveling at all: it is the target of the first act where all its gems are obtainable; earlier
  acts are gap-filled (below). Non-stage tabs ("BuyList", "Gear", "Atlas") are not stages.
- Fill per-act gaps in this order: (1) the source's text order ("Get the skill gems in this order", "Support Gem Order",
  "Gem Priority", "Skill Gem Level Priority"); (2) its loadout order; (3) reasoning from its skills: main damage skill and
  its first supports, then the boss skill, then buffs and Spirit gems, then movement. Uncut gem levels never exceed the act's
  limit; the main damage skill gets the re-cut first unless the source says otherwise. Mark every filled gap "Suggested:".

## The author's important notes → hints at the right moment
Look for notes the author stresses: IMPORTANT, "Important!!!", "extremely important", "make sure", "remember to", "do NOT",
bold or capitalised lines, warning emoji (🚨 ⚠ ❗). Each becomes ONE short hint where the player needs it, never a paragraph:
- Tied to a character level (a respec, a swap, "reach level 5 before the Rust King", "save currency until 33"): breakpoints
  {act, minLevel, maxLevel} with text starting "Important: …". Keep the window short (until the action is done, usually
  2–4 levels) so it does not crowd later zones. The bars show it with a "!" marker in every zone of that act and level range.
- Tied to a zone or a boss ("get the Clamping Trap in the Red Vale", "swap set 2 before the boss"): zones[zone].notes for the
  zone, bosses[] (shown with a ☠ marker in the boss zone) for fight prep.
- Tied to shopping ("buy a Changeling Talisman from Renly on the first town visit"): vendorChecks in that town and level.
- Play-style rules for the whole campaign ("use Pounce, do NOT sprint", "keep a dagger in weapon set 2"): the first line of
  acts[act].notes of the act where it starts. Once, not repeated in every act.
- Generic advice that applies to any build (flask tiers, movement speed boots): only if the route lacks it, as generic.zones.
The bars show at most 8 build lines per zone (zone gems, zone notes, bosses, breakpoints, regex, in that order). Keep at
most 3 notes per zone so an important line is never cut off.

## Research the build before writing JSON
1. Inventory the supplied guides and their variants before drafting. For each Mobalytics guide, enumerate every tab/variant
   by label and URL or variant ID. Open each one individually (including early ranges such as levels 6–14, alternatives and
   endgame). If the fetched page only exposes the default setup, use the interactive planner. After switching, verify the
   active variant and read its own Skills, Gear, Passive Tree and notes. A list of tab labels or one default page is insufficient.
   For every linked or supplied PoB/PoB2 URL, export code or build file, open or decode the build itself and inspect all
   relevant skill-group sets, weapon/item sets, passive trees and notes. Finding the PoB link is only the first step.
   Record the exact ordered skill groups and every support in each group, including utility, Spirit and weapon-set skills.
   Record gem levels, support tiers, gear/weapon set, passives, ascendancy and level, attribute, Spirit and socket requirements.
   If required primary variants or PoB data remain inaccessible, explicitly list the missing stages/exports and request the
   exact links, exports or screenshots. You may draft verified stages, but do not save an incomplete pack as the full update.
   Never assume an unread tab repeats the previous links.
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
   Diff each consecutive pair of verified snapshots by skill group, support and weapon set. Classify every change as
   acquisition, tier upgrade, move, replacement, unlink or retirement. A support that disappears from one group and appears
   in another is a move if the player can reuse that gem. Check alternatives and weapon-set visibility before declaring a gem
   retired. If the exact route timing is unknown, record the change and its trigger in breakpoints and the act notes.
   Keep the default timer route unless a sourced route change is needed; if you supply one, keep the full sequence the gem plan uses.

For a timer or speedrun route, put the ordered splits in routes[].steps. "zone" is the DESTINATION that triggers
the split. For an unknown destination, leave it "" to split manually. For manual Act 5/6 milestones prefix the name
with "Act 5" or "Act 6". Each route needs a unique name. Pack import adds a preset under Campaign → Route.
In generic.zones, "zone" instead names the place where the player reads the hint. For a confirmed reward,
include text, kind, optional quest name, scope ("optional", "story" or "league"), permanent (boolean) and source URL.
If a reward or destination for 1.0 lacks a source, omit it. Never fabricate Client.txt ids, quest names or values.

## Two layers
- generic: campaign hints for EVERY build (what to do in a zone, rewards, how to read the map). The app
  ships the full Acts 1–6 guide. Packs can add or replace hints in any act.
- builds: what changes because of the build (gems, supports, gear, breakpoints, vendor regex, boss tactics).
  A build NEVER repeats generic route steps ("kill the boss, take the waypoint"): the generic layer shows them.

## File shape
{
  "format": "${PACK_FORMAT}",
  "id": "lowercase-id",                 // a-z 0-9 . _ - ; stable: re-importing the same id replaces the pack
  "name": "Human readable name",
  "author": "…", "version": "1", "patch": "1.0.0", "updated": "YYYY-MM-DD", "source": "https://…",
  "description": "one line",
  "routes": [{"name": "My Act 5", "steps": [{"name": "Act 5 · The Hideaway", "zone": "The Hideaway", "hint": "Free Cedrus and defeat Odyg."}]}],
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
                            "target": "skill a support goes into", "level": 1, "minLevel": 4, "replace": "old skill", "from": "skill a support moves from",
                            "rewardZone": "zone whose route gem reward this is, when not the point zone"}]}],
              "drops": {"plans": {"act1": {"Skill": [[1, "Gem", null, "note"]], "Support": [[1, "Gem", "Target"]]}},
                        "targets": {"act1": [["Main skill", "Support 1", "Support 2"]]},
                        "swaps": {"act1": ["what moves where", "what to look for on the weapon"]}}}
}
Campaign acts: act1 through act6. Use the supplied zone order. Keep optional detours and parallel Act 6 rescues out of mandatory splits.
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
9. Use the hint markup below so the app shows icons and highlights, the same way as the built-in campaign guide.

## Hint markup the app highlights (use it in steps, notes, summaries, boss text, vendor details)
- [[gem:ice-nova|Ice Nova]]: gem chip with the gem's icon. The text after | must be the exact English gem name (the icon is
  looked up by it); the slug is the name in lowercase with hyphens.
- [[boss:the-executioner|The Executioner]]: highlighted boss with a tooltip. Tag every boss you name.
- [[npc:renly|Renly]], [[area:mud-burrow|Mud Burrow]], [[item:lesser-jewellers-orb|Lesser Jeweller's Orb]],
  [[obj:abandoned-stash|Abandoned Stash]]: NPC, area, item and object chips. Use slugs of the built-in catalog where they
  exist; an unknown slug is still highlighted, and pack "entities" can add tooltips for your own.
- Reward tags in braces at the end of a step: "Kill [[boss:the-rust-king|The Rust King]] {Skill Gem Lv3}". Tags that name a
  Skill, Support or Spirit gem show the uncut gem icon; other tags ({+30 Spirit}) show as a reward chip.
- "Uncut Skill Gem (Lv 3) → [[gem:ice-nova|Ice Nova]]" is the line format for zones[…].gems.
- gemPlan actions are drawn with gem icons automatically in the bars, the HUD and the Skills window. Do not repeat them as
  zone notes; use notes for what the icons cannot say (why, what to keep, when to retry).
- Never put markup inside JSON keys or zone names, and keep "[[" balanced: broken markup is shown as plain text.

## Turning a mobalytics / Maxroll / PoB build into a pack
1. Passport: name, class, ascendancy, author, source URL, patch, date.
2. Fill one complete loadout per covered act from the researched progression,
   including unchanged links. For a shared Act 4–6 setup, use separate act keys if it is valid in all three. Keep endgame separate.
3. Use gemPlan.points for confirmed acquisitions and route-timed changes. A point's optional step name must match the step played
   in that zone; use it for repeated towns. Keep points in route order. Each socketing action names its target skill. A support move
   has from + target; a support swap has replace + target; a skill swap has replace without target. For a support that leaves
   its group without a replacement use {"gem":"Support name","target":"Old skill","remove":true,"source":"When to unlink"}.
   For a skill and its attached links use {"gem":"Old skill","remove":true,"source":"When to retire it"}.
   Use move instead of remove + cut when reusing an owned support. Move supports out before removing their old group.
   Use minLevel when the change becomes applicable at a known level. Keep the same names across the pack.
   A gem cut from a guaranteed route reward (get_campaign_gem_sources) links to it in the overlays ("Skill Gem Lv1 → gem") when
   the point zone is that reward's zone and kind and level agree; if the gem is cut later in another zone, set rewardZone to the
   reward's zone. Random drops ("when it drops"), moves (from) and removals (remove) never link to an Uncut Gem reward.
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

## Gem progression: fill all four parts for EVERY act the build covers
The Skills window and the bars show these per act. The guaranteed gem sources per act, the highest usable gem level per act
and the gem level → character level table are listed at the end of these rules (MCP: get_campaign_gem_sources).
1. TARGET LINKS = gemPlan.drops.targets[act]: every skill group the player should have at the END of the act, main damage skill
   first, then secondary/boss skills, buffs and Spirit gems, movement. Each row is [skill, support 1, support 2, …] with supports
   in priority order (support 1 = the most important). Repeat groups carried over from the previous act. Fit the support
   sockets the act realistically gives (Jeweller's Orbs found by then).
2. CURRENT LINKS = gemPlan.points: what the player really has at each point of the route using ONLY guaranteed sources: the class
   start skill, quest and story rewards, story bosses, fixed chests, and the optional side content the route does. Put each
   action in the zone where the gem is received, with "source" naming the boss/NPC/chest and the Uncut level
   ("Rust King · Uncut Skill Gem (Lv 3)"), "kind", "level", and for supports "target". Random drops do NOT go into points;
   they go into the priorities below. Replayed to the end of an act, the current links must be a subset of that act's targets;
   the difference is exactly what the priorities cover.
3. SUPPORT PRIORITY = gemPlan.drops.plans[act].Support, ordered: row 1 is the first support to cut when an Uncut Support Gem
   drops. Row = [tier, support, target skill, note]. Tier = the Uncut Support Gem level that offers it: tier 1 in Act 1, tier 2
   supports start dropping in Act 2, tier 3 in Act 3, tier 4 in Act 4. Say what a higher tier replaces
   ("Replaces Elemental Armament I") and which skill gets a surplus copy, so every extra support drop has an answer.
4. SKILL PRIORITY = gemPlan.drops.plans[act].Skill, ordered: first the new skills of the act with the Uncut level and the
   character level that unlocks them ([9, "Shockburst Shards", null, "From character level 31"]), then upgrades of owned skills
   with tier 0 in the order to level them ([0, "Galvanic Rounds", null, "Upgrade first: main clear"]). With this list every
   Uncut Skill Gem drop has an answer: cut a planned new skill if its level fits, otherwise re-cut the first skill whose gem
   level lags behind. Add one acts[act].notes line with the gem levels to reach by the end of the act
   ("Gem levels by the end of Act 2: Galvanic Rounds 7, Permafrost Bolts 6").
Also give each covered act one loadout ("act": "actN") with the full skill set of that act, including buffs, Spirit gems and
movement, each skill with the character "level" from which it is in the bar. Use one canonical gem name everywhere
(loadouts, targets, points, drops). A gem level above what the act gives, a support tier that has not started dropping, or a
target with no point, pick or explained source (ascendancy skill, unique item) is reported as advice by validate_pack.

## Vendor checks: build-specific and timed
- vendorChecks drive the "Vendor" task in the bars when the player is in that town at that level. Use the weapon bases and
  levels the source names first (e.g. "Bombard Crossbow at 33"), and the source's shopping advice ("save currency until 33"
  means no extra weapon checks before 33). Where the source names nothing for an act, write one check per weapon
  breakpoint of the BUILD'S weapon type, using the bases the build wields: a crossbow build checks crossbow bases (e.g. Tense
  Crossbow from level 5, Varnished from 16, Dyad from 20), a spell build checks wands/staves/foci with +levels to its spell
  type, a bow build checks bows and quivers, a minion build checks sceptres or +minion levels. Name the base, the mods to
  compare (added damage of the build's type, +skill levels, attack/cast speed, reload speed) and when to check again.
- Add the off-hand, armour or jewellery checks the build needs (shield for block builds, attribute or resistance gaps that stop a
  gem swap). Movement speed boots are a sensible extra check early in Act 1–2, never the only one.
- "zone" is a town or hub with vendors (marked (town) in the zone list) of the act given in "act"; "minLevel" is when the base
  becomes usable or when the check is worth making; "maxLevel" ends it when a later check supersedes it.

## Check the progression before returning the pack
- Replay the plan from the first pickup through every town revisit, skill swap and act boundary. At each step, reconstruct the
  current skills and supports from the actions so far. A skill or support stays until an explicit move, replacement or removal.
  Leave a complete usable setup between milestones and carry unchanged target links into the next act.
- Compare the current links, target links, drop priorities and loadouts. Use one canonical name per gem, make every support's
  target explicit, and check that the planned setup fits the sockets, attributes and Spirit available then. Confirm that skipping
  an optional source or arriving below a breakpoint still leaves a usable setup and tells the player when to retry.
- Match every route-bound action to the zone where the player is standing and to the correct visit. Use exact step names if
  supplied. If a location is unconfirmed, put the advice at a verified level or in drop priorities.
- For every covered act, check: targets, support priority, skill priority and a loadout exist; every target gem has a point,
  a pick or an explained source; supports name their target skill; gem levels fit the act's limits.
- Check vendorChecks against the weapon type of the source build and its breakpoints in every act.
- Check the structure mapping: every campaign stage of the source is used by an act (or noted as endgame), every act between
  the first and the last covered one has targets, every stressed note of the author became a hint, and the character levels
  in loadouts, breakpoints and vendorChecks fall inside their act's level span (validate_pack reports the ones that do not).
- Compare the result with the source build one last time: same class, ascendancy, weapon, main skills and core links. Undo any
  change the source does not need. For every covered act, diff targets[act] against the source's tab for that act: every
  gem and support that differs needs a "Suggested:" or "Changed from source:" line. Compare loadouts too, including order,
  group membership, support tiers, weapon sets and unchanged links. For multiple stages within an act, also compare the
  reconstructed links at each checkpoint. validate_pack cannot see the source, so this diff is yours to do.
- In the handoff, list the primary build, each verified variant and PoB set with its act or level range, the main link changes,
  any supplemental advice used and any access gaps.
- Run validate_pack when available and fix errors, warnings that would hide or misplace an action, and the progression advice
  (unless the source build deliberately differs). Keep the pack and build IDs stable when correcting an earlier version so an
  import updates the same build.
`;

/** "Act 1: The Riverbank, Clearfell Encampment (×5), …" — compact, for the AI prompt. */
export function zoneListText(route: GenericRoute): string {
  return routeZones(route).map(act => `${act.act} (${act.name}): ${act.zones.map(z => z.zone + (z.areaId ? ` [${z.areaId}]` : '') + (z.town ? ' (town)' : '') + (z.visits > 1 ? ` ×${z.visits}` : '')).join(', ')}`).join('\n');
}

/** Everything an AI chat needs in one paste: rules, the zone list and an example pack. */
export function aiPrompt(route: GenericRoute, example: unknown, task = 'Convert the build I paste next into an Exile Desk guide pack.', steps?: readonly RouteStep[]): string {
  const timer = steps ? stepHere(steps).map((zone, index) => zone && steps[index].name ? `- ${zone} | ${steps[index].name}` : '').filter(Boolean) : [];
  return `${PACK_GUIDELINES}
## Zone list (route ${route.patch})
${zoneListText(route)}

## Guaranteed campaign gem sources (route ${route.patch})
${campaignGemSourcesText(route)}
${timer.length ? '\n## Built-in timer steps (current zone | step name, in route order)\n' + timer.join('\n') + '\n' : ''}
## Example pack
${JSON.stringify(example, null, 2)}

## Task
${task}
`;
}
