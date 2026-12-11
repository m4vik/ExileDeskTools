import test from 'node:test';
import assert from 'node:assert/strict';
import {FULL_CAMPAIGN_STEPS, campaignDraft, isCampaignDraft} from '../src/campaignPresets.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actFiveTemplate, actSixTemplate, emptyLateActTemplate} from '../src/actFiveSixRoute.ts';
import {interludeRoute} from '../src/interludeRoute.ts';
import {stepHere} from '../shared/guide/position.ts';
import {resolveZoneAdvance, tagStepActs} from '../shared/campaignTracker.ts';
import {applyGeneric, makePack, readPack} from '../shared/guide/pack.ts';
import {zoneHints} from '../shared/guide/resolve.ts';
import type {GenericRoute} from '../shared/guide/schema.ts';
import generic from '../shared/guideData/genericRoute.json' with {type:'json'};

test('six act timer and guide agree; manual milestones do not split on unrelated log entries', () => {
  const route = generic as unknown as GenericRoute;
  const acts = tagStepActs(FULL_CAMPAIGN_STEPS);
  assert.deepEqual([...new Set(acts)], route.acts.map(a => a.id));
  for (const step of [...actFiveTemplate, ...actSixTemplate]) {
    assert.equal(step.zone, '');
    assert.equal(resolveZoneAdvance(FULL_CAMPAIGN_STEPS, FULL_CAMPAIGN_STEPS.indexOf(step), 'Kingsmarch'), null);
  }
  assert.deepEqual(stepHere(FULL_CAMPAIGN_STEPS).slice(-2), ['', '']);
  const act5 = route.acts.find(a => a.id === 'act5')!;
  assert.ok(act5.zones.some(zone => zone.rewards?.some(reward => reward.quest === 'Pleasure and Pain')));
});

test('migrates only unmodified legacy presets; a custom or edited route survives', () => {
  const old = {build: 'Campaign to Atlas · 0.5.5', steps: [...FULL_CAMPAIGN_STEPS.slice(0, -actFiveTemplate.length-actSixTemplate.length), ...interludeRoute]};
  assert.deepEqual(campaignDraft(old), campaignDraft(null));
  const custom = structuredClone(old);
  custom.steps[3].mini = 'My own note';
  assert.equal(campaignDraft(custom), custom);
  const oldLate = {build: 'Interludes · Tavakai → Atlas · 0.5.5', steps: interludeRoute};
  assert.deepEqual(campaignDraft(oldLate).steps, actFiveTemplate);
  const emptyAct5 = {build: 'Act 5 · 1.0 template', steps: emptyLateActTemplate(5)};
  assert.deepEqual(campaignDraft(emptyAct5).steps, actFiveTemplate);
  const oldFull = {...campaignDraft(null), steps: [
    ...FULL_CAMPAIGN_STEPS.slice(0, -2), ...emptyLateActTemplate(5), ...emptyLateActTemplate(6),
  ]};
  assert.deepEqual(campaignDraft(oldFull), campaignDraft(null));
  const beforeUnaUpdate = structuredClone(campaignDraft(null));
  const grimTangle = beforeUnaUpdate.steps.find(step => step.zone === 'The Grim Tangle')!;
  grimTangle.mini = 'Use spikes at the Tree of Souls';
  grimTangle.hint = 'Follow the glowing roots to the Tree of Souls and use the spikes. Orange mushrooms help find the path.';
  assert.deepEqual(campaignDraft(beforeUnaUpdate), campaignDraft(null));
  const standalone = {build: 'Act 1 · full route', steps: beforeUnaUpdate.steps.slice(0, actOneRoute.length)};
  assert.deepEqual(campaignDraft(standalone).steps, actOneRoute);
  grimTangle.hint += ' My custom tip.';
  assert.equal(campaignDraft(beforeUnaUpdate), beforeUnaUpdate);
  assert.equal(campaignDraft(standalone), standalone);
  assert.match(actFiveTemplate[0].hint, /Dear Veronica.*Skill Gem Lv14/);
  assert.match(actSixTemplate[0].hint, /Oriana, the Fractured and The Beast/);
  assert.ok(isCampaignDraft(custom));
  assert.ok(!isCampaignDraft({build: 'Saved', steps: [null]}));
});

test('a route-only pack survives export/import; malformed or blank names have a precise field path', () => {
  const route = {name: 'Act 6 manual test', steps: [{name: 'Act 6 · Objective', zone: '', hint: 'Split manually.'}]};
  const json = makePack({name: 'Timer tests', id: 'timer-tests'}, {routes: [route]});
  const imported = readPack(JSON.stringify(json));
  assert.ok(imported.ok);
  assert.deepEqual(imported.pack.routes, [route]);
  const invalid = readPack(JSON.stringify({...json, routes: [{name: ' ', steps: [{name:'A'}]}]}));
  assert.ok(!invalid.ok);
  assert.ok(invalid.errors.some(e => e.path === '$.routes[0].name'));
  assert.ok(invalid.errors.some(e => e.path === '$.routes[0].steps[0].zone'));
});

test('pack rewards keep source, scope and permanence through validation and generic overlays', () => {
  const reward = {kind:'spirit' as const, text:'Test reward', quest:'Example objective', scope:'optional' as const, permanent:true, source:'https://example.org/reward'};
  const patch = {act:'act6', zone:'Example Test Area', rewards:[reward]};
  const result = readPack(JSON.stringify(makePack({name:'Test', id:'test'}, {generic:[patch]})));
  assert.ok(result.ok);
  assert.deepEqual(result.pack.generic?.zones[0].rewards,[reward]);
  const route = applyGeneric(generic as unknown as GenericRoute, result.pack.generic!.zones);
  assert.ok(zoneHints({route,zone:patch.zone}).find(h=>h.kind==='reward')?.text.includes('Example objective · Test reward · optional · permanent'));
});

test('late-act progress follows Client.txt area IDs and counts repeated zones once', async () => {
  const {lateActProgress} = await import('../shared/campaignLateProgress.ts');
  const act = (generic as unknown as GenericRoute).acts.find(guide => guide.id === 'act6')!;
  const result = lateActProgress(act, [
    {zone: 'G6_town', duration: 2000},
    {zone: 'All That Remains', duration: 3000},
    {zone: 'Kingsmarch', duration: 4000},
  ], 'G6_5');
  assert.equal(result.visited, 2);
  assert.equal(result.rows.find(row => row.current)?.zone.zone, "Oriana's Dream");
  assert.equal(result.rows.find(row => row.zone.areaId === 'G6_town')?.durationMs, 5000);
  assert.equal(result.rows.find(row => row.zone.areaId === 'G6_6_2')?.visited, false);
});
