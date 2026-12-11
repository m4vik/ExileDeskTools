import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {builtinBuilds} from '../shared/guide/builtinBuilds.ts';
import {fromNative, importBuild} from '../shared/guide/importers.ts';
import {
  applyGeneric, examplePack, exportBuild, fullTemplate, genericToPatches, makePack, PACK_FORMAT, readPack, routeZones, validatePack,
} from '../shared/guide/pack.ts';
import {aiPrompt} from '../shared/guide/packGuidelines.ts';
import {buildVendorChecksFor, buildZoneNotes, locateZone, zoneHints} from '../shared/guide/resolve.ts';
import {gemProgress} from '../shared/gemProgress.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {FULL_CAMPAIGN_STEPS} from '../src/campaignPresets.ts';
import type {BuildGuide, GenericRoute} from '../shared/guide/schema.ts';

const route = JSON.parse(readFileSync(new URL('../shared/guideData/genericRoute.json', import.meta.url), 'utf8')) as GenericRoute;
const buildsDir = new URL('../shared/guideData/builds/', import.meta.url);
const pack = (extra: Record<string, unknown>) => ({format: PACK_FORMAT, id: 't', name: 'Test', ...extra});

test('a pack can move an owned support, unlink it later and retire a skill at a level gate', () => {
  const actions = [
    {source: 'First gem', gem: 'Spark'},
    {source: 'First support', gem: 'Arcane Tempo', kind: 'Support', target: 'Spark'},
    {source: 'Next gem', gem: 'Ice Nova'},
  ];
  const change = [
    {source: 'Switch main skill', gem: 'Arcane Tempo', from: 'Spark', target: 'Ice Nova', minLevel: 6},
    {source: 'Switch main skill', gem: 'Spark', remove: true, minLevel: 6},
  ];
  const removal = {source: 'Free a socket', gem: 'Arcane Tempo', target: 'Ice Nova', remove: true};
  const input = pack({builds: [{name: 'Switches', gemPlan: {points: [
    {zone: 'The Riverbank', actions},
    {zone: 'Clearfell Encampment', actions: change},
    {zone: 'The Grelwood', actions: [removal]},
  ]}}]});
  const result = readPack(JSON.stringify(input), undefined, {route});
  assert.ok(result.ok);
  const plan = result.pack.builds![0].gemPlan!;
  assert.equal(plan.points[1].actions[1].remove, true);
  assert.equal(plan.points[2].actions[0].remove, true);
  const steps = [
    {zone: 'Clearfell Encampment', hint: ''},
    {zone: 'The Grelwood', hint: ''},
    {zone: 'The Red Vale', hint: ''},
  ];
  const below = gemProgress(steps, 1, plan, 'The Riverbank', undefined, 5).links;
  assert.ok(below.get('Spark')?.has('Arcane Tempo'));
  const ready = gemProgress(steps, 1, plan, 'The Riverbank', undefined, 6).links;
  assert.equal(ready.has('Spark'), false);
  assert.deepEqual([...ready.get('Ice Nova')!], ['Arcane Tempo']);
  const later = gemProgress(steps, 2, plan, 'The Riverbank', undefined, 6).links;
  assert.deepEqual([...later.get('Ice Nova')!], []);
  assert.equal(ready.has('Arcane Tempo'), false);
  assert.equal(later.has('Arcane Tempo'), false);
  Object.assign(removal, {level: 1});
  assert.equal(readPack(JSON.stringify(input), undefined, {route}).ok, false);
});

test('the crossbow example imports, carries earlier links into Act 2 and resolves vendor checks by town and level', () => {
  const input = readFileSync(new URL('../docs/templates/crossbow-campaign-example.json', import.meta.url), 'utf8');
  const result = readPack(input, undefined, {route, steps: FULL_CAMPAIGN_STEPS});
  assert.ok(result.ok);
  assert.deepEqual(result.warnings, []);
  const build = result.pack.builds![0];
  const progress = gemProgress(actTwoRoute, 2, build.gemPlan, undefined, FULL_CAMPAIGN_STEPS);
  assert.deepEqual([...progress.links.get('Permafrost Bolts')!], ['Ice Bite I']);
  assert.deepEqual([...progress.links.get('Galvanic Rounds')!], ['Elemental Armament II']);
  const belowLevel = gemProgress(actTwoRoute, 2, build.gemPlan, undefined, FULL_CAMPAIGN_STEPS, 13);
  assert.equal(belowLevel.links.has('Galvanic Rounds'), false);
  assert.equal(belowLevel.links.get('Permafrost Bolts')?.has('Ice Bite I'), true);
  assert.equal(build.gemPlan?.drops?.plans.act3.Skill[0][1], 'Shockburst Shards');
  assert.equal(build.gemPlan?.drops?.targets.act6[2][0], 'Stormblast Bolts');

  const checksAt = (zone: string, level: number, done: string[] = []) => buildVendorChecksFor(build, zone, 'act2', level, done);
  assert.equal(checksAt('Mawdun Mine', 16).length, 0);
  assert.equal(checksAt('The Ardura Caravan', 15)[0].ready, false);
  const varnished = checksAt('The Ardura Caravan', 16)[0];
  assert.equal(varnished.title, 'Varnished Crossbow');
  assert.equal(varnished.ready, true);
  assert.equal(checksAt('The Ardura Caravan', 16, [varnished.id])[0].title, 'Dyad Crossbow');
  assert.equal(checksAt('The Ardura Caravan', 20)[0].ready, true);

  const exported = makePack({id: result.pack.id, name: result.pack.name}, {builds: [build]});
  const importedAgain = readPack(JSON.stringify(exported), undefined, {route, steps: FULL_CAMPAIGN_STEPS});
  assert.ok(importedAgain.ok);
  assert.deepEqual(importedAgain.pack.builds![0].vendorChecks, build.vendorChecks);
  assert.deepEqual(importedAgain.pack.builds![0].gemPlan, build.gemPlan);
});

test('targets-only plans survive import and a mismatched town visit is reported', () => {
  const result = validatePack(pack({builds: [{name: 'Targets', gemPlan: {
    points: [{zone: 'Clearfell Encampment', step: 'Defeat Geonor', actions: [{gem: 'Permafrost Bolts'}]}],
    drops: {targets: {act1: [['Permafrost Bolts', 'Ice Bite I']]}},
  }}]}), {route, steps: FULL_CAMPAIGN_STEPS});
  assert.ok(result.ok);
  assert.deepEqual(result.pack.builds![0].gemPlan?.drops?.targets.act1, [['Permafrost Bolts', 'Ice Bite I']]);
  assert.equal(result.warnings[0]?.path, '$.builds[0].gemPlan.points[0].step');
});

test('the full template validates and, applied as is, reproduces the built-in route', () => {
  const result = validatePack(fullTemplate(route), {route});
  assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.errors.slice(0, 3)));
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(applyGeneric(route, result.pack.generic!.zones).acts, route.acts);
});

test('the template files in docs/templates import without errors or warnings', () => {
  for (const file of ['pack-template.json', 'pack-example.json', 'build-template.json']) {
    const result = readPack(readFileSync(new URL(`../docs/templates/${file}`, import.meta.url), 'utf8'), file, {route});
    assert.ok(result.ok, `${file}: ${result.ok ? '' : JSON.stringify(result.errors)}`);
    assert.deepEqual(result.warnings.filter(w => !/act5|New Zone Name/.test(w.message + w.path)), [], file);
  }
});

test('the committed template is up to date with the route (run node scripts/export-pack-template.ts)', () => {
  const file = JSON.parse(readFileSync(new URL('../docs/templates/pack-template.json', import.meta.url), 'utf8'));
  assert.deepEqual(file, JSON.parse(JSON.stringify(fullTemplate(route))));
});

test('a bare exile-desk-build/1 file and an Exile-UI guide still import, wrapped in a pack', () => {
  const bare = readPack(readFileSync(new URL('../docs/templates/build-template.json', import.meta.url), 'utf8'), 'b.json', {route});
  assert.ok(bare.ok);
  assert.equal(bare.pack.builds?.length, 1);
  assert.equal(bare.pack.builds![0].id, 'import:my-build-name');
  assert.equal(bare.pack.builds![0].pack, bare.pack.id);
  const guideFile = readdirSync(buildsDir).find(name => name.startsWith('cobraweed'))!;
  const guide = readPack(readFileSync(new URL(guideFile, buildsDir), 'utf8'), guideFile, {route});
  assert.ok(guide.ok, guide.ok ? '' : JSON.stringify(guide.errors));
  assert.equal(guide.pack.builds?.length, 1);
});

test('errors name the exact path and refuse the pack', () => {
  const result = validatePack(pack({builds: [{
    name: 'B',
    zones: {'The Grelwood': {regex: [{label: 'long', regex: 'x'.repeat(260)}]}},
    loadouts: [{label: 'Act 1', skills: [{supports: ['a']}, {gem: 'Ice Nova', weaponSet: 3}]}],
    gemPlan: {points: [{zone: 'The Riverbank', actions: [{gem: 'Ice Nova', kind: 'Spell'}]}]},
  }]}), {route});
  assert.equal(result.ok, false);
  const paths = result.ok ? [] : result.errors.map(e => e.path);
  assert.deepEqual(paths.sort(), [
    '$.builds[0].gemPlan.points[0].actions[0].kind',
    '$.builds[0].loadouts[0].skills[0].gem',
    '$.builds[0].loadouts[0].skills[1].weaponSet',
    '$.builds[0].zones["The Grelwood"].regex[0].regex',
  ]);
});

test('missing name, wrong format and an empty pack are errors', () => {
  const result = validatePack({format: 'exile-desk-pack/9', id: 'Bad Id'}, {route});
  assert.equal(result.ok, false);
  const paths = result.ok ? [] : result.errors.map(e => e.path);
  for (const path of ['$.format', '$.name', '$.id', '$']) assert.ok(paths.includes(path), path);
  const bad = readPack('{ not json', 'x.json');
  assert.equal(bad.ok, false);
});

test('unknown zones, acts and fields are warnings, not errors', () => {
  const result = validatePack(pack({
    zonez: {},
    generic: {zones: [{zone: 'Grelwood', steps: ['x']}]},
    builds: [{name: 'B', zones: {'Not A Zone': {notes: ['n']}}, acts: {act9: {notes: ['n']}}}],
  }), {route});
  assert.ok(result.ok);
  const paths = result.warnings.map(w => w.path);
  assert.ok(paths.includes('$.zonez'));
  assert.ok(paths.includes('$.generic.zones[0].zone'));
  assert.ok(paths.includes('$.builds[0].zones["Not A Zone"]'));
  assert.ok(paths.includes('$.builds[0].acts.act9'));
});

test('generic add appends once, replace swaps, visit picks one town visit, a new act5 zone is created', () => {
  const visits = route.acts[0].zones.filter(z => z.zone === 'Clearfell Encampment').length;
  assert.ok(visits > 1);
  const merged = applyGeneric(route, [
    {zone: 'The Grelwood', steps: ['My tip'], mode: 'add'},
    {zone: 'The Grelwood', steps: ['My tip'], mode: 'add'},
    {zone: 'The Riverbank', steps: ['Only this'], mode: 'replace'},
    {zone: 'Clearfell Encampment', visit: 2, steps: ['Second visit only']},
    {act: 'act5', zone: 'Brand New Zone', areaId: 'G5_test_new', steps: ['Do the thing']},
    {zone: 'Nowhere', steps: ['ignored']},
  ]);
  const grelwood = merged.acts[0].zones.filter(z => z.zone === 'The Grelwood');
  for (const zone of grelwood) assert.equal(zone.steps.filter(s => s === 'My tip').length, 1);
  assert.deepEqual(locateZone(merged, 'The Riverbank')!.zone.steps, ['Only this']);
  const towns = merged.acts[0].zones.filter(z => z.zone === 'Clearfell Encampment');
  assert.deepEqual(towns.map(t => t.steps.includes('Second visit only')), towns.map((_, i) => i === 1));
  const act5 = merged.acts.find(a => a.id === 'act5');
  assert.equal(act5?.name, 'Act 5');
  assert.equal(locateZone(merged, 'G5_test_new')?.zone.zone, 'Brand New Zone');
  assert.ok(!JSON.stringify(merged).includes('ignored'));
  // The built-in route object is untouched.
  assert.ok(!route.acts[0].zones.some(z => z.steps.includes('My tip')));
  // And the bars read the merged hint.
  assert.ok(zoneHints({zone: 'The Grelwood', route: merged}).some(h => h.text === 'My tip'));
});

test('interlude patches find the route\'s single "interludes" act', () => {
  const zone = 'The Glade';
  const patches = [{act: 'interlude1', zone, steps: ['Interlude tip']}];
  const archived = {patch: '0.5.5', acts: [{id: 'interludes', name: 'Interludes', zones: [{zone, steps: []}]}]};
  assert.ok(locateZone(applyGeneric(archived, patches), zone)?.zone.steps.includes('Interlude tip'));
  assert.ok(!applyGeneric(route, patches).acts.some(a => a.id.startsWith('interlude')));
});

const comparable = (build: BuildGuide) => {
  const {id: _id, origin: _origin, pack: _pack, source: _source, ...rest} = build;
  return JSON.parse(JSON.stringify(rest));
};

test('every built-in and bundled build survives export → pack → import with its data intact', () => {
  const bundled = readdirSync(buildsDir).filter(name => name.endsWith('.json')).map(file => {
    const result = importBuild(readFileSync(new URL(file, buildsDir), 'utf8'), file);
    assert.ok(result.ok, file);
    return result.build;
  });
  const all = [...builtinBuilds(), ...bundled];
  assert.ok(all.length >= 6);
  for (const build of all) {
    const file = JSON.stringify(makePack({id: 'export', name: build.name}, {builds: [build]}));
    const result = readPack(file, undefined, {route});
    assert.ok(result.ok, `${build.name}: ${result.ok ? '' : JSON.stringify(result.errors.slice(0, 3))}`);
    const back = result.pack.builds![0];
    assert.equal(back.id, 'import:' + build.id.replace(/^(import|builtin):/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    // Same notes everywhere the bars look.
    const expected = fromNative({...build}).ok ? comparable((fromNative({...build}) as {build: BuildGuide}).build) : null;
    assert.deepEqual(comparable(back), expected, build.name);
    for (const zone of Object.keys(build.zones ?? {}).slice(0, 5)) {
      assert.deepEqual(buildZoneNotes(back, zone).notes, buildZoneNotes(build, zone).notes, `${build.name} ${zone}`);
    }
  }
});

test('exported builds drop app-only fields and empty arrays', () => {
  const out = exportBuild({format: 'exile-desk-build/1', id: 'builtin:ice-shot', name: 'Ice', origin: 'builtin', pack: 'x',
    zones: {'The Riverbank': {gems: [], notes: ['n'], regex: []}}});
  assert.equal(out.id, 'ice-shot');
  assert.equal('origin' in out, false);
  assert.equal('pack' in out, false);
  assert.deepEqual(out.zones, {'The Riverbank': {notes: ['n']}});
});

test('the zone list and AI prompt cover every route act and the rules', () => {
  const zones = routeZones(route);
  assert.deepEqual(zones.map(z => z.act), route.acts.map(a => a.id));
  assert.equal(zones[0].zones.find(z => z.zone === 'Clearfell Encampment')?.visits, route.acts[0].zones.filter(z => z.zone === 'Clearfell Encampment').length);
  const prompt = aiPrompt(route, examplePack());
  assert.ok(prompt.includes(PACK_FORMAT) && prompt.includes('The Grelwood') && prompt.includes('250'));
  assert.equal(genericToPatches(route).length, route.acts.reduce((n, a) => n + a.zones.length, 0));
});

test('MCP server: lists tools, refuses an invalid pack, saves a valid one to the packs folder', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'exile-desk-packs-'));
  process.env.EXILE_DESK_PACKS = dir;
  const {handle} = await import('./mcp.ts');
  const call = (name: string, args: Record<string, unknown>) =>
    (handle({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: args}}) as {result: {content: {text: string}[]; isError?: boolean}}).result;
  const list = handle({jsonrpc: '2.0', id: 1, method: 'tools/list'}) as {result: {tools: {name: string}[]}};
  // The pack tools; the market tools (server/mcpTools/market.ts) are listed too and tested in mcp.test.ts.
  const names = list.result.tools.map(t => t.name);
  for (const name of ['add_pack', 'get_generic_hints', 'get_guidelines', 'get_pack', 'get_template', 'list_packs', 'list_zones', 'remove_pack', 'validate_pack']) {
    assert.ok(names.includes(name), name);
  }
  assert.equal(handle({jsonrpc: '2.0', method: 'notifications/initialized'}), null);
  assert.equal(call('add_pack', {pack: {format: PACK_FORMAT, name: 'x'}}).isError, true);
  const saved = call('add_pack', {pack: examplePack()});
  assert.equal(saved.isError, undefined, saved.content[0].text);
  assert.ok(existsSync(join(dir, 'my-pack.json')));
  assert.equal(call('add_pack', {pack: examplePack()}).isError, true);   // exists, no overwrite
  assert.equal(call('add_pack', {pack: JSON.stringify(examplePack()), overwrite: true}).isError, undefined);
  const again = readPack(readFileSync(join(dir, 'my-pack.json'), 'utf8'), 'my-pack.json', {route});
  assert.ok(again.ok);
  assert.ok(call('list_packs', {}).content[0].text.includes('"my-pack"'));
  assert.equal(call('remove_pack', {id: '../desk'}).isError, true);
  assert.equal(call('remove_pack', {id: 'my-pack'}).isError, undefined);
  assert.ok(!existsSync(join(dir, 'my-pack.json')));
});
