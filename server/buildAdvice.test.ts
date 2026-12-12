import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {buildAdvice} from '../shared/guide/buildAdvice.ts';
import {actForLevel, actGemLimits, actLevelSpans, campaignGemSources, campaignGemSourcesText} from '../shared/guide/campaignGemSources.ts';
import {examplePack, readPack, validatePack, PACK_FORMAT} from '../shared/guide/pack.ts';
import {aiPrompt, PACK_GUIDELINES} from '../shared/guide/packGuidelines.ts';
import type {GenericRoute} from '../shared/guide/schema.ts';

const route = JSON.parse(readFileSync(new URL('../shared/guideData/genericRoute.json', import.meta.url), 'utf8')) as GenericRoute;

test('guaranteed gem sources come from the route with kind, level and optional flag', () => {
  const sources = campaignGemSources(route);
  const renly = sources.find(s => s.zone === 'Clearfell Encampment' && s.kind === 'Skill');
  assert.deepEqual([renly?.act, renly?.level, renly?.optional], ['act1', 1, false]);
  assert.ok(sources.some(s => s.zone === 'The Grelwood' && s.kind === 'Support' && s.level === 1 && s.optional));
  assert.ok(sources.some(s => s.zone === 'Mawdun Mine' && s.kind === 'Skill' && s.level === 6));
  assert.ok(sources.some(s => s.zone === 'Isle of Kin' && s.kind === 'Support' && s.level === 4));
  assert.ok(sources.some(s => s.zone === 'Whakapanu Island' && s.kind === 'Any' && s.level === 11), 'Kaimana reward from the tip');
  assert.equal(sources.some(s => /Aoife/.test(s.text)), false, 'speculative tips are left out');
  const limits = actGemLimits(route);
  assert.deepEqual(limits.find(l => l.act === 'act1'), {act: 'act1', areaLevels: [1, 15], maxSkillLevel: 5, maxSupportTier: 1});
  assert.equal(limits.find(l => l.act === 'act2')?.maxSupportTier, 2);
  assert.match(campaignGemSourcesText(route), /Lv 9 → char 31/);
});

test('the AI prompt and guidelines carry fidelity, per-act progression, vendor and markup rules', () => {
  for (const phrase of ['Fidelity', 'One build, one author', 'per-act variants', 'Changed from source: Old → New', 'Mirage Archer → Projected Mirage', 'TARGET LINKS', 'CURRENT LINKS', 'SUPPORT PRIORITY', 'SKILL PRIORITY', 'Vendor checks', '[[gem:ice-nova|Ice Nova]]', 'Source structure → acts', 'Level snapshot', 'Grouped acts', 'important notes', 'Important: …']) {
    assert.ok(PACK_GUIDELINES.includes(phrase), phrase);
  }
  const prompt = aiPrompt(route, examplePack());
  for (const phrase of ['each one individually', 'levels 6–14', 'priority build', 'open or decode the build itself', 'Diff each consecutive pair', '"remove":true']) {
    assert.ok(prompt.includes(phrase), phrase);
  }
  assert.ok(prompt.includes('Guaranteed campaign gem sources') && prompt.includes('Mawdun Mine: Skill Lv 6'));
  assert.ok(prompt.includes('Clearfell Encampment [G1_town] (town)') || prompt.includes('Clearfell Encampment (town)'));
});

test('the example build and the templates need no progression advice', () => {
  for (const file of ['pack-example.json', 'build-template.json', 'crossbow-campaign-example.json', 'ruetoo-tactician-mobalytics-campaign.json', 'ds-lily-djinn-sorceress-levels-example.json']) {
    const result = readPack(readFileSync(new URL(`../docs/templates/${file}`, import.meta.url), 'utf8'), file, {route});
    assert.ok(result.ok, file);
    assert.deepEqual(result.pack.builds!.flatMap(b => buildAdvice(b, route)), [], file);
  }
});

test('advice names missing priorities, sourceless targets, out-of-act levels and vendor checks outside towns', () => {
  const result = validatePack({format: PACK_FORMAT, id: 't', name: 'T', builds: [{name: 'Gaps',
    loadouts: [{label: 'Act 1', act: 'act1', skills: [{gem: 'Ice Nova', supports: []}], gear: [{slot: 'Weapon', item: 'Withered Wand', mods: []}]}],
    vendorChecks: [{id: 'w', act: 'act1', zone: 'The Grelwood', minLevel: 5, title: 'Wand', detail: 'Compare.'}],
    gemPlan: {
      points: [{zone: 'The Riverbank', actions: [{source: 'Miller', gem: 'Ice Nova', kind: 'Skill', level: 7}]}],
      drops: {plans: {act1: {Skill: [[0, 'Ice Nova']], Support: [[2, 'Spell Echo', 'Frost Bomb']]}}, targets: {act1: [['Ice Nova', 'Ice Bite I']]}},
    },
  }]}, {route});
  assert.ok(result.ok);
  const advice = buildAdvice(result.pack.builds![0], route);
  const at = (path: string) => advice.find(a => a.path === path)?.message ?? '';
  assert.match(at('$.gemPlan.drops.targets.act1[0][1]'), /Ice Bite I.*no source/);
  assert.match(at('$.gemPlan.drops.plans.act1.Support[0][0]'), /tier 2/);
  assert.match(at('$.gemPlan.drops.plans.act1.Support[0][2]'), /Frost Bomb/);
  assert.match(at('$.gemPlan.points[0].actions[0].level'), /Lv 7/);
  assert.match(at('$.vendorChecks[0].zone'), /not a town/);
});

test('character levels map to acts from the route area levels', () => {
  assert.deepEqual(actLevelSpans(route), [
    {act: 'act1', from: 1, to: 15}, {act: 'act2', from: 16, to: 31}, {act: 'act3', from: 32, to: 45},
    {act: 'act4', from: 46, to: 53}, {act: 'act5', from: 54, to: 60}, {act: 'act6', from: 61, to: 65},
  ]);
  assert.deepEqual([13, 20, 35, 50, 60, 61, 65].map(level => actForLevel(route, level)), ['act1', 'act2', 'act3', 'act4', 'act5', 'act6', 'act6']);
  assert.match(campaignGemSourcesText(route), /Character level → act .*act1 1–15, act2 16–31, act3 32–45, act4 46–53, act5 54–60, act6 61–65/);
});

test('advice names acts skipped between covered ones and levels after the act', () => {
  const result = validatePack({format: PACK_FORMAT, id: 't', name: 'T', builds: [{name: 'Levels',
    acts: {act1: {summary: 'a'}, act3: {summary: 'c'}},
    loadouts: [{label: 'Act 1', act: 'act1', skills: [{gem: 'Spark', supports: [], level: 30}], gear: []}],
    breakpoints: [{act: 'act1', minLevel: 25, text: 'Important: never shown'}, {act: 'act2', minLevel: 14, text: 'early is fine'}],
    vendorChecks: [{id: 'w', act: 'act1', zone: 'Clearfell Encampment', minLevel: 40, title: 'Wand', detail: 'Compare.'}],
  }]}, {route});
  assert.ok(result.ok);
  const advice = buildAdvice(result.pack.builds![0], route);
  const at = (path: string) => advice.find(a => a.path === path)?.message ?? '';
  assert.match(at('$.gemPlan.drops.targets.act2'), /between covered acts.*16–31/);
  assert.match(at('$.loadouts[0].skills[0].level'), /level 30 is after act1/);
  assert.match(at('$.breakpoints[0].minLevel'), /never show/);
  assert.equal(at('$.breakpoints[1].minLevel'), '', 'a level before the act is not an error');
  assert.match(at('$.vendorChecks[0].minLevel'), /level 40 is after act1/);
});

test('MCP: validate_pack returns advice and the gem sources tool answers per act', async () => {
  const {handle} = await import('./mcp.ts');
  const call = (name: string, args: Record<string, unknown>) =>
    (handle({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: args}}) as {result: {content: {text: string}[]; isError?: boolean}}).result;
  const checked = JSON.parse(call('validate_pack', {pack: {format: PACK_FORMAT, name: 'x', builds: [{name: 'b', acts: {act1: {summary: 's'}}}]}}).content[0].text);
  assert.equal(checked.ok, true);
  assert.ok(checked.advice.some((a: {path: string}) => a.path === '$.builds[0].gemPlan'));
  const sources = JSON.parse(call('get_campaign_gem_sources', {act: 'act2'}).content[0].text);
  assert.ok(sources.sources.length && sources.sources.every((s: {act: string}) => s.act === 'act2'));
  assert.equal(sources.limits[0].act, 'act2');
  assert.deepEqual(sources.characterLevelByAct, [{act: 'act2', from: 16, to: 31}]);
});
