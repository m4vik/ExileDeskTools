// Campaign progression on real PoE 2 (0.5.x) Client.txt lines, against the built-in route.
// The desktop engine (src-tauri/src/main.rs poll + zones.rs) follows the same rules; its twin test is
// `client_log_drives_the_run_like_the_game`.
import assert from 'node:assert/strict';
import test from 'node:test';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {actThreeRoute} from '../src/actThreeRoute.ts';
import {actFourRoute} from '../src/actFourRoute.ts';
import {interludeRoute} from '../src/interludeRoute.ts';
import zones from '../shared/campaignZones.json' with {type: 'json'};
import {createZoneFollower, parseClientLogLine, resolveZoneAdvance, resolveZoneId, shouldAutoStart, tagStepActs} from '../shared/campaignTracker.ts';
import {zoneMatches} from '../shared/campaignZoneMatch.ts';

const FULL = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute, ...interludeRoute];
const t = '2026/12/09 10:00:00 123456 abc [DEBUG Client 7]';
const i = '2026/12/09 10:00:00 123456 abc [INFO Client 7]';

test('Client.txt: area IDs from "Generating level", arrivals, and lines that are not zone entries', () => {
  assert.equal(parseClientLogLine(`${t} Generating level 6 area "G1_4" with seed 3982730194`), 'G1_4');
  assert.equal(parseClientLogLine(`${i} : You have entered The Grelwood.`), 'The Grelwood');
  assert.equal(parseClientLogLine(`${i} : Вы вошли в область Чащоба.`), 'Чащоба');
  assert.equal(parseClientLogLine(`${i} [SCENE] Set Source [The Grelwood]`), null);
  assert.equal(parseClientLogLine(`${i} [SCENE] Set Source [(null)]`), null);
  assert.equal(parseClientLogLine(`${i} : Nil (Monk) is now level 15`), null);
  assert.equal(parseClientLogLine(`${i} : @From Bob: You have entered The Grelwood.`), null);
});

test('every zoned step of the built-in route matches a Client.txt area ID', () => {
  const ids = new Set(Object.keys(zones).map(id => id.toLowerCase()));
  const unmatched = FULL.filter(step => step.zone.trim()).filter(step => !resolveZoneId(step.zone) && !ids.has(step.zone.toLowerCase()));
  assert.deepEqual(unmatched.map(step => step.name), []);
  // …and each step's area ID enters that step (the ID is what the game logs).
  for (const step of FULL.filter(s => s.zone.trim())) assert.ok(zoneMatches(step.zone, resolveZoneId(step.zone)!), step.name);
});

test('acts are detected in order over the full route', () => {
  const acts = tagStepActs(FULL);
  const order = acts.filter((act, n) => act !== acts[n - 1]);
  assert.deepEqual(order, ['act1', 'act2', 'act3', 'act4', 'interlude']);
  assert.equal(acts.length, FULL.length);
});

test('the localized arrival after "Generating" is one entry, not a second zone', () => {
  const follow = createZoneFollower();
  assert.equal(follow(`${t} Generating level 14 area "G1_13_1" with seed 1`), 'G1_13_1');
  assert.equal(follow(`${i} : Вы вошли в область Фермы Огама.`), null);
  assert.equal(follow(`${i} : You have entered Ogham Village.`), 'Ogham Village');
});

/** Plays log lines through the follower and the resolver like the engine does; returns the completed count. */
function play(lines: string[], completed = 0, zone = '') {
  const follow = createZoneFollower();
  for (const line of lines) {
    const z = follow(line);
    if (!z) continue;
    const same = !!zone && zoneMatches(zone, z);
    zone = z;
    if (same) continue;
    const target = resolveZoneAdvance(FULL, completed, z);
    if (target !== null) completed = target + 1;
  }
  return {completed, zone};
}

test('Act 1 on real lines: one split per arrival, a portal back never skips a zone', () => {
  const grelwood = FULL.findIndex(step => step.zone === 'The Grelwood');
  const redVale = FULL.findIndex(step => step.zone === 'The Red Vale');
  assert.equal(redVale, grelwood + 1);
  let s = play([
    `${t} Generating level 1 area "G1_1" with seed 1`,
    `${t} Generating level 3 area "G1_town" with seed 2`, `${i} : You have entered Clearfell Encampment.`,
    `${t} Generating level 4 area "G1_2" with seed 3`, `${i} : You have entered Clearfell.`,
    `${t} Generating level 6 area "G1_4" with seed 4`, `${i} : You have entered The Grelwood.`,
  ]);
  assert.equal(s.completed, grelwood + 1, 'Grelwood reached, the Red Vale is next');
  // Sell in town and portal back (same instance: no "Generating" line).
  s = play([`${i} : You have entered Clearfell Encampment.`, `${i} : You have entered The Grelwood.`], s.completed, s.zone);
  assert.equal(s.completed, grelwood + 1, 'still on the Red Vale');
  s = play([`${t} Generating level 7 area "G1_5" with seed 5`], s.completed, s.zone);
  assert.equal(s.completed, redVale + 1);
});

test('Hunting Grounds → town → back does not skip Freythorn; a boss step in between still auto-advances', () => {
  const hunting = FULL.findIndex(step => step.zone === 'Hunting Grounds');
  const s = play([`${i} : You have entered Clearfell Encampment.`, `${i} : You have entered Hunting Grounds.`], hunting + 1, 'G1_11');
  assert.equal(s.completed, hunting + 1);
  const boss = [{name: 'Grelwood', zone: 'The Grelwood', hint: ''}, {name: 'Kill the boss', zone: '', hint: ''}, {name: 'Back', zone: 'The Grelwood', hint: ''}];
  assert.equal(resolveZoneAdvance(boss, 1, 'G1_4'), 2);
});

test('auto-start: the route\'s first zone, or The Riverbank only for an Act 1 route', () => {
  assert.ok(shouldAutoStart(FULL, 'G1_1'));
  assert.ok(shouldAutoStart(actTwoRoute, 'G2_1') || shouldAutoStart(actTwoRoute, resolveZoneId(actTwoRoute[0].zone) ?? ''));
  assert.equal(shouldAutoStart(actTwoRoute, 'G1_1'), false);
  assert.equal(shouldAutoStart(interludeRoute, 'G1_1'), false);
});
