import test from 'node:test';
import assert from 'node:assert/strict';
import {linkGemRewards} from '../shared/guide/gemRewardLinks.ts';
import type {BuildGemPlan} from '../shared/guide/schema.ts';

const steps = [
  'Kill [[boss:beira|Beira]] {+10% Cold Res}',
  '(Optional) [[area:mud-burrow|Mud Burrow]] → [[boss:the-devourer|The Devourer]] {Skill Gem Lv2}',
  '(Optional) [[obj:abandoned-stash|Abandoned Stash]] {Skill Gem Lv1}',
];

test('a route gem reward links to the build gem cut from it (kind and level agree)', () => {
  const plan: BuildGemPlan = {points: [{zone: 'Clearfell', actions: [{source: 'stash', gem: 'Contagion', level: 1, kind: 'Skill'}]}]};
  const links = linkGemRewards('Clearfell', steps, plan);
  assert.equal(links[0][0], undefined, 'resistance is not a gem');
  assert.equal(links[1][0], undefined, 'Lv2 reward does not take a Lv1 plan gem');
  assert.equal(links[2][0]?.gem, 'Contagion');
});

test('moves, other zones and missing plans do not link; rewardZone moves the link', () => {
  const plan: BuildGemPlan = {points: [
    {zone: 'Clearfell', actions: [{source: 'move', gem: 'Controlled Destruction', from: 'Spark', kind: 'Support'}]},
    {zone: 'The Grelwood', actions: [{source: 'x', gem: 'Spark', level: 2, kind: 'Skill'}]},
    {zone: 'The Grelwood', actions: [{source: 'Devourer', gem: 'Volcano', level: 2, kind: 'Skill', rewardZone: 'Clearfell'}]},
  ]};
  const links = linkGemRewards('Clearfell', steps, plan);
  assert.equal(links[1][0]?.gem, 'Volcano');
  assert.equal(links[2][0], undefined);
  assert.deepEqual(linkGemRewards('Clearfell', steps, undefined), [[undefined], [undefined], [undefined]]);
});

test('each plan action is used once, in route order', () => {
  const plan: BuildGemPlan = {points: [{zone: 'Z', actions: [{source: 'a', gem: 'A', kind: 'Support'}]}]};
  const links = linkGemRewards('Z', ['{Support Gem Lv1}', '{Support Gem Lv1}'], plan);
  assert.equal(links[0][0]?.gem, 'A');
  assert.equal(links[1][0], undefined);
});

test('random-drop picks ("When it drops") never take a guaranteed reward', () => {
  const plan: BuildGemPlan = {points: [{zone: 'Z', actions: [{source: 'When it drops', gem: 'Unleash', kind: 'Support'}, {source: 'Areagne', gem: 'Controlled Destruction', level: 1, kind: 'Support'}]}]};
  assert.equal(linkGemRewards('Z', ['{Support Gem Lv1}'], plan)[0][0]?.gem, 'Controlled Destruction');
});

test('a provisional league gem does not consume the build link for a confirmed reward', () => {
  const plan: BuildGemPlan = {points: [{zone: 'Z', actions: [{source: 'Quest', gem: 'Spark', level: 2, kind: 'Skill'}]}]};
  const links = linkGemRewards('Z', [
    '(Optional) League mechanic (0.5.5 reference) {Uncut Skill Gem Lv2}',
    'Turn in the quest {Skill Gem Lv2}',
  ], plan);
  assert.deepEqual(links[0], [undefined]);
  assert.equal(links[1][0]?.gem, 'Spark');
});
