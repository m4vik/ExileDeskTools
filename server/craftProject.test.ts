import assert from 'node:assert/strict';
import test from 'node:test';
import {findCraftRecipeStep, readCraftProject, writeCraftProject, type SavedCraftProject} from '../shared/craftProject.ts';

const recipe = {title: 'Лук для прокачки', position: 1, text: '02:35 Добавить гнездо'};
const bow = {name: 'Dualstring Bow', rarity: 'rare' as const, limit: 3, mods: [], sockets: 0, socketLimit: 2 as const};
const start = {item: bow, label: 'Начало'};
const saved: SavedCraftProject = {
  id: 'local-only', title: 'Лук · вариант',
  project: {mechanicsVersion: '0.5.5', pool: [], branches: [
    {name: 'Основная', steps: [start, {item: {...bow, sockets: 1}, label: 'Artificer', cost: 0.02, recipe}]},
    {name: 'Вариант', steps: [start, {item: {...bow, corrupted: true}, label: 'Vaal', cost: 0}]},
  ], branch: 1, step: 0},
};

test('portable project retains selection, branches, mechanics, links and zero versus unknown cost', () => {
  const decoded = readCraftProject(writeCraftProject(saved));
  assert.equal(decoded.title, saved.title);
  assert.equal(decoded.project.mechanicsVersion, '0.5.5');
  assert.equal(decoded.project.branch, 1);
  assert.equal(decoded.project.step, 0);
  assert.deepEqual(decoded.project.branches.map(branch => branch.steps.map(step => step.cost)), [[undefined, 0.02], [undefined, 0]]);
  assert.deepEqual(decoded.project.branches[0].steps[1].recipe, recipe);
  assert.ok(!Object.hasOwn(decoded, 'id'));
  assert.deepEqual(findCraftRecipeStep({active:'copy', projects:[{...decoded, id:'copy'}]}, recipe),
    {id:'copy', branch:0, step:1});
  assert.equal(findCraftRecipeStep({active:'copy', projects:[{...decoded, id:'copy'}]}, {...recipe, text:'Другой шаг'}), undefined);
});

test('import rejects an invalid branch index, socket count and negative cost', () => {
  for (const [invalid, label] of [
    [writeCraftProject(saved).replace('"branch": 1', '"branch": 4'), /branch/],
    [writeCraftProject(saved).replace('"sockets": 1', '"sockets": 7'), /sockets/],
    [writeCraftProject(saved).replace('"cost": 0.02', '"cost": -1'), /cost/],
  ] as const) {
    assert.throws(() => readCraftProject(invalid), label);
  }
});

test('explicit fracture eligibility survives project export and manual modifier entry', async () => {
  const {readAffixes} = await import('../shared/craftSimulation.ts');
  const mods = readAffixes('prefix | hp | Life | 70 | lock\nsuffix | abyss | Abyssal | desecrated\nsuffix | other | Special | 10 | ineligible', false);
  assert.deepEqual(mods.map(mod => [mod.protected, mod.fractureExclusion]), [[true, undefined], [false, 'desecrated'], [false, 'ineligible']]);
  const input = {title: 'Fracture', project: {...saved.project, mechanicsVersion: '1.0.0', branch: 0, step: 0,
    branches: [{name: 'main', steps: [{...start, item: {...bow, mods}}]}]}};
  const decoded = readCraftProject(writeCraftProject(input));
  assert.deepEqual(decoded.project.branches[0].steps[0].item.mods.map(mod => mod.fractureExclusion), [undefined, 'desecrated', 'ineligible']);
  assert.throws(() => readCraftProject(writeCraftProject(input).replace('"desecrated"', '"guess"')), /fractureExclusion/);
  assert.throws(() => readAffixes('prefix | a | A | ineligible | lock', false));
});
