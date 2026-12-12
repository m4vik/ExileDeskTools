import test from 'node:test';
import assert from 'node:assert/strict';
import routeJson from '../shared/guideData/genericRoute.json' with {type: 'json'};
import {flattenRoute, locateVisit, locateZone, matchesEntry, zoneHints, type ZoneLocation} from '../shared/guide/resolve.ts';
import {resolvePosition, stepHere} from '../shared/guide/position.ts';
import {isTownZone} from '../shared/campaignTracker.ts';
import type {GenericRoute} from '../shared/guide/schema.ts';
import {FULL_CAMPAIGN_STEPS} from '../src/campaignPresets.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';

const route = routeJson as unknown as GenericRoute;
const flat = flattenRoute(route);
const indexOf = (l: ZoneLocation | undefined) => l ? flat.findIndex(f => f.actIndex === l.actIndex && f.zoneIndex === l.zoneIndex) : -1;
/** The route entries after a visit, up to the next visit of the same zone. */
function ahead(index: number) {
  const out = [];
  for (let i = index + 1; i < flat.length && i <= index + 5; i++) {
    if (flat[i].zone.zone === flat[index].zone.zone) break;
    out.push(flat[i]);
  }
  return out;
}

/** The bars' view of a step: the visit picked from the position (next destination + the zones before). */
function visitAt(steps: typeof FULL_CAMPAIGN_STEPS, i: number) {
  const here = stepHere(steps);
  return locateVisit(route, here[i], {next: steps[i].zone, history: here.slice(0, i)});
}

test('Grelwood checkpoint hints follow both visits without routing through Una in town', () => {
  const steps = FULL_CAMPAIGN_STEPS;
  const first = visitAt(steps, steps.findIndex(step => step.zone === 'The Red Vale'))!;
  const second = visitAt(steps, steps.findIndex(step => step.zone === 'The Grim Tangle'))!;
  assert.equal(first.zone.zone, 'The Grelwood');
  assert.equal(first.zone.next, 'The Red Vale');
  assert.ok(first.zone.steps.some(step => /mushrooms.*checkpoint/.test(step)));
  assert.equal(second.zone.visit, 'return');
  assert.equal(second.zone.next, 'The Grim Tangle');
  assert.ok(second.zone.steps.some(step => /checkpoint travel/.test(step)));
  assert.equal(flat[indexOf(second) + 1].zone.zone, 'The Grim Tangle');
  assert.ok(flat[indexOf(second) + 1].zone.steps.some(step => /Summon.*Una/.test(step)));
});

test('Plunder’s Point is an optional detour after Hinekora, with Arastas as the next campaign split', () => {
  const steps = FULL_CAMPAIGN_STEPS;
  const arastas = steps.findIndex(step => step.zone === 'Arastas');
  const departure = visitAt(steps, arastas)!;
  assert.equal(departure.zone.next, 'Arastas');
  assert.ok(departure.zone.steps.some(step => /^\(Optional\).*Hinekora.*4 Torn Maps.*Plunder/.test(step)));
  const area = flat.findIndex(entry => entry.zone.zone === "Plunder's Point");
  assert.ok(area > flat.findIndex(entry => entry.zone.zone === 'Trial of the Ancestors'));
  assert.ok(area < flat.findIndex(entry => entry.zone.zone === 'Arastas'));
  assert.ok(!steps.some(step => step.zone === "Plunder's Point"));
});

test('Act 2 caravan: after the Buried Shrines the bars show the Valley of the Titans visit, not the first one', () => {
  const steps = actTwoRoute;
  const i = steps.findIndex(s => s.zone === 'Valley of the Titans');
  const full = [...FULL_CAMPAIGN_STEPS];
  const at = full.findIndex(s => s.name === steps[i].name);
  const visit = visitAt(full, at)!;
  assert.equal(visit.zone.areaId, 'G2_town');
  assert.ok(ahead(indexOf(visit)).some(l => matchesEntry(l.zone, 'Valley of the Titans')), 'the visit leads to the Valley');
  const first = locateZone(route, 'The Ardura Caravan')!;
  assert.notEqual(indexOf(visit), indexOf(first), 'not the opening visit');
  const hints = zoneHints({zone: 'G2_town', route, location: visit});
  assert.notDeepEqual(hints.map(h => h.text), zoneHints({zone: 'G2_town', route}).map(h => h.text));
});

test('Client.txt in town picks the nearest town step, and that step picks the matching visit', () => {
  const steps = FULL_CAMPAIGN_STEPS;
  const bonePits = steps.findIndex(s => s.zone === 'The Bone Pits');
  // In the Bone Pits (cursor on the step played there), then back to the caravan.
  const position = resolvePosition({steps, observed: 'G2_town', cursor: bonePits + 1})!;
  assert.equal(steps[position.stepIndex].zone, 'Keth');
  const visit = locateVisit(route, 'G2_town', {next: steps[position.stepIndex].zone, history: stepHere(steps).slice(0, position.stepIndex)})!;
  assert.ok(ahead(indexOf(visit)).some(l => matchesEntry(l.zone, 'Keth')));
});

test('every town stop of the full route resolves to a visit that leads where the step goes, when the route has one', () => {
  const steps = FULL_CAMPAIGN_STEPS;
  const here = stepHere(steps);
  let checked = 0;
  here.forEach((zone, i) => {
    if (!zone || !isTownZone(zone) || !steps[i].zone) return;
    const visits = flat.map((l, k) => matchesEntry(l.zone, zone) ? k : -1).filter(k => k >= 0);
    const leading = visits.filter(k => ahead(k).some(l => matchesEntry(l.zone, steps[i].zone)));
    if (visits.length < 2 || !leading.length) return;
    const visit = visitAt(steps, i);
    // The app's route and the generic route order some zones differently (Act 2 takes the Halani Gates
    // before the Mawdun mine): coming straight from the zone the player just left is as good a fit.
    const came = [...here.slice(0, i)].reverse().find(z => z && !matchesEntry({zone}, z));
    const straightFrom = indexOf(visit) > 0 && !!came && matchesEntry(flat[indexOf(visit) - 1].zone, came);
    assert.ok(leading.includes(indexOf(visit)) || straightFrom, `${steps[i].name}: picked ${visit?.zone.areaId}#${indexOf(visit)}, expected one of ${leading}`);
    checked++;
  });
  assert.ok(checked >= 15, `checked ${checked} town stops`);
});

test('without context a repeated zone keeps the first visit; a zone seen once is found as before', () => {
  assert.equal(indexOf(locateVisit(route, 'G1_town')), indexOf(locateZone(route, 'G1_town')));
  assert.equal(indexOf(locateVisit(route, 'The Red Vale', {next: 'Clearfell Encampment'})), indexOf(locateZone(route, 'The Red Vale')));
  assert.equal(locateVisit(route, 'Nowhere'), undefined);
  assert.equal(locateVisit(null, 'G1_town'), undefined);
});

test('the coming-from zone separates visits when the next zone is unknown', () => {
  // Act 1: Clearfell Encampment after the Red Vale (Renly's spikes), not the opening visit.
  const visit = locateVisit(route, 'Clearfell Encampment', {history: ['The Riverbank', 'Clearfell Encampment', 'Clearfell', 'The Grelwood', 'The Red Vale']})!;
  assert.match(visit.zone.steps[0], /Runed Spikes/);
});

test('a town stop no visit fits gets no stale visit (the step instruction shows instead)', () => {
  const location = locateVisit(route, 'Kingsmarch', {next: 'Nowhere Isle', history: ['Somewhere Else']});
  assert.equal(location, undefined);
  // zoneHints then falls back to the lines the caller passes (the route step's instruction).
  const hints = zoneHints({zone: 'Kingsmarch', route, location, fallbackGeneric: ['Pick Nowhere Isle on the map']});
  assert.deepEqual(hints.map(h => h.text), ['Pick Nowhere Isle on the map']);
});

/** Where the route continues from a visit, skipping a revisit of the zone just left and optional detours. */
const leadsTo = (index: number, zone: string) => ahead(index).slice(0, 2).some(l => matchesEntry(l.zone, zone)) ||
  (flat[index].zone as {next?: string}).next === zone ||
  // A town visit can include a short detour written into its own steps (Act 2: Halani Gates and back).
  flat[index].zone.steps.some(step => step.toLowerCase().includes(zone.replace(/^The /, '').toLowerCase()));

// Every town stop of the app's campaign route, acts 1–6 (Acts 5–6 are manual templates until 1.0 data lands).
// `came` is the zone the player returns from; the picked visit must sit right after it and lead to `next`.
const TOWN_STOPS: Array<{act: string; town: string; came: string; next: string}> = [
  {act: 'act1', town: 'Clearfell Encampment', came: 'The Riverbank', next: 'Clearfell'},
  {act: 'act1', town: 'Clearfell Encampment', came: 'The Red Vale', next: 'The Grelwood'},
  {act: 'act1', town: 'Clearfell Encampment', came: 'Ogham Village', next: 'Ogham Village'},
  {act: 'act2', town: 'The Ardura Caravan', came: 'Vastiri Outskirts', next: 'The Halani Gates'},
  {act: 'act2', town: 'The Ardura Caravan', came: 'The Halani Gates', next: 'Mawdun Quarry'},
  {act: 'act2', town: 'The Ardura Caravan', came: 'Mawdun Mine', next: "Traitor's Passage"},
  {act: 'act2', town: 'The Ardura Caravan', came: 'The Halani Gates', next: 'Mastodon Badlands'},
  {act: 'act2', town: 'The Ardura Caravan', came: 'The Bone Pits', next: 'Keth'},
  {act: 'act2', town: 'The Ardura Caravan', came: 'Buried Shrines', next: 'Valley of the Titans'},
  {act: 'act2', town: 'The Ardura Caravan', came: 'The Titan Grotto', next: 'Deshar'},
  {act: 'act2', town: 'The Ardura Caravan', came: 'The Spires of Deshar', next: 'Dreadnought'},
  {act: 'act3', town: 'Ziggurat Encampment', came: 'Sandswept Marsh', next: 'Jungle Ruins'},
  {act: 'act3', town: 'Ziggurat Encampment', came: 'The Azak Bog | Azak Bog', next: 'The Drowned City'},
  {act: 'act3', town: 'Ziggurat Encampment', came: 'Apex of Filth', next: 'Temple of Kopec'},
  {act: 'act4', town: 'Kingsmarch', came: 'The Black Chambers', next: 'Whakapanu Island'},
  {act: 'act4', town: 'Kingsmarch', came: 'Singing Caverns', next: 'Shrike Island'},
  {act: 'act4', town: 'Kingsmarch', came: 'Shrike Island', next: 'Abandoned Prison'},
  {act: 'act4', town: 'Kingsmarch', came: 'Solitary Confinement', next: 'Isle of Kin'},
  {act: 'act4', town: 'Kingsmarch', came: 'Volcanic Warrens', next: 'Eye of Hinekora'},
  {act: 'act4', town: 'Kingsmarch', came: 'Trial of the Ancestors', next: 'Kedge Bay'},
  {act: 'act4', town: 'Kingsmarch', came: "Journey's End", next: 'Arastas'},
  {act: 'act4', town: 'Kingsmarch', came: 'The Excavation', next: 'Ngakanu'},
  {act: 'act5', town: 'The Hideaway', came: 'Oriath Harbour', next: 'Slums of Theopolis'},
  {act: 'act6', town: 'All That Remains', came: 'Square of the Saviour', next: 'Corrupted Expanse'},
];

test('the app route visits towns exactly at the stops the table lists (acts 1–4)', () => {
  const steps = FULL_CAMPAIGN_STEPS;
  const here = stepHere(steps);
  const stops = here.flatMap((zone, i) => zone && isTownZone(zone) && steps[i].zone ? [`${zone} → ${steps[i].zone}`] : []);
  assert.deepEqual(stops, TOWN_STOPS.map(s => `${s.town} → ${s.next}`));
});

for (const stop of TOWN_STOPS) {
  test(`${stop.act} ${stop.town}: back from ${stop.came}, the bars show the visit that leads to ${stop.next}`, () => {
    const steps = FULL_CAMPAIGN_STEPS;
    const here = stepHere(steps);
    const i = here.findIndex((zone, k) => zone === stop.town && steps[k].zone === stop.next && here.slice(0, k).includes(stop.came));
    assert.ok(i >= 0, 'the stop is on the app route');
    const visit = visitAt(steps, i);
    assert.ok(visit, 'a visit is found');
    assert.equal(visit.act.id, stop.act);
    const index = indexOf(visit);
    assert.ok(leadsTo(index, stop.next), `visit #${index} (${visit.zone.steps[0]}) does not lead to ${stop.next}`);
    // The town's own lines show (not the fallback), tagged like the campaign page.
    const hints = zoneHints({zone: stop.town, route, location: visit, fallbackGeneric: ['FALLBACK']});
    assert.ok(hints.some(h => h.kind === 'step'), 'the visit brings its steps');
    assert.ok(!hints.some(h => h.text === 'FALLBACK'));
  });
}
