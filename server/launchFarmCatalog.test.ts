import test from 'node:test';
import assert from 'node:assert/strict';
import {LAUNCH_FARMS} from '../src/farmLaunch.ts';
import {farmCategory, filterFarmStrategies} from '../shared/farmFilter.ts';
import tablets from '../src/farmTablets.json' with {type:'json'};
import resources from '../src/resourceCatalog.json' with {type:'json'};

test('launch plans are searchable in their own mechanic and link to source material', () => {
  for (const farm of LAUNCH_FARMS) {
    assert.ok(filterFarmStrategies(LAUNCH_FARMS, {mechanic:farmCategory(farm), budget:'all', query:farm.name}).includes(farm));
    assert.ok(farm.links.length && farm.links.every(link => new URL(link.url).protocol === 'https:'));
  }
  assert.equal(LAUNCH_FARMS.filter(farm => farm.openTrade).length, 1);
});

test('tablet dataset distinguishes the published bases, uniques, prefixes and suffixes', () => {
  assert.equal(tablets.bases.length, 8);
  assert.equal(tablets.uniques.length, 9);
  assert.equal(tablets.affixes.filter(([kind]) => kind === 'Prefix').length, 13);
  assert.equal(tablets.affixes.filter(([kind]) => kind === 'Suffix').length, 77);
  assert.ok(tablets.affixes.some(([kind, effect]) => kind === 'Suffix' && effect.includes('buried Strongboxes')));
});

test('catalog has unique primary destinations and browsable HTTP sources', () => {
  assert.equal(new Set(resources.map(r => r.url)).size, resources.length);
  for (const resource of resources) {
    for (const url of [resource.url, ...resource.links.map(l => l.url)]) {
      assert.equal(new URL(url).protocol, 'https:');
    }
    assert.ok(resource.title && resource.description && resource.language && resource.category);
  }
  assert.ok(resources.some(r => r.title.includes('GuyThatDies')));
  assert.ok(resources.some(r => r.language === 'CN' && r.url.includes('bilibili')));
});
