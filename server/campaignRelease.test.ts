import test from 'node:test';
import assert from 'node:assert/strict';
import {FULL_CAMPAIGN_STEPS, campaignDraft, isCampaignDraft} from '../src/campaignPresets.ts';
import {actFiveTemplate, actSixTemplate} from '../src/actFiveSixRoute.ts';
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
  for (const id of ['act5', 'act6']) assert.deepEqual(route.acts.find(a => a.id === id)?.zones, []);
});

test('migrates only unmodified legacy presets; a custom or edited route survives', () => {
  const old = {build: 'Campaign to Atlas · 0.5.5', steps: [...FULL_CAMPAIGN_STEPS.slice(0, -actFiveTemplate.length-actSixTemplate.length), ...interludeRoute]};
  assert.deepEqual(campaignDraft(old), campaignDraft(null));
  const custom = structuredClone(old);
  custom.steps[3].mini = 'My own note';
  assert.equal(campaignDraft(custom), custom);
  const oldLate = {build: 'Interludes · Tavakai → Atlas · 0.5.5', steps: interludeRoute};
  assert.deepEqual(campaignDraft(oldLate).steps, actFiveTemplate);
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
