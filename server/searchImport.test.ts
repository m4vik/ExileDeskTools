import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildWorkspace, checkSearch, searchImportTools} from './mcpTools/searchImport.ts';

const vendored = (name: string) => JSON.parse(readFileSync(new URL(`../trade/desktop/src/vendor/ee2-query/data/trade/${name}.json`, import.meta.url), 'utf8')).result;
const data = {
  items: (vendored('items') as {id: string; entries: Record<string, unknown>[]}[]).flatMap(c => c.entries.map(e => ({...e, category: c.id}))) as never,
  stats: (vendored('stats') as {id: string; entries: Record<string, unknown>[]}[]).flatMap(g => g.entries.map(e => ({...e, group: g.id}))) as never,
  source: 'test',
};
const headhunter = {status: {option: 'securable'}, name: 'Headhunter', type: 'Heavy Belt',
  filters: {type_filters: {filters: {rarity: {option: 'unique'}}}, misc_filters: {filters: {corrupted: {option: 'false'}}}}};

test('a correct unique search passes', () => {
  assert.deepEqual(checkSearch({name: 'HH', query: headhunter}, data).errors, []);
});

test('wrong base, unknown unique, bad stat id, bad filter option and a match-all search are reported', () => {
  const wrongBase = checkSearch({query: {...headhunter, type: 'Leather Belt'}}, data).errors;
  assert.match(wrongBase[0], /has base Heavy Belt/);
  assert.match(checkSearch({query: {name: 'Seven-League Step', type: 'Rawhide Boots'}}, data).errors[0], /no unique named/);
  assert.deepEqual(checkSearch({query: {name: 'Seven-League Step'}, allow_unlisted: true}, data).errors, []);
  const stat = checkSearch({query: {type: 'Ancestral Tiara', stats: [{type: 'and', filters: [{id: 'explicit.stat_0000', value: {min: 1}}]}]}}, data).errors;
  assert.match(stat[0], /stat id "explicit.stat_0000" does not exist/);
  const option = checkSearch({query: {type: 'Ancestral Tiara', filters: {type_filters: {filters: {rarity: {option: 'legendary'}}}}}}, data).errors;
  assert.match(option[0], /rarity" option "legendary"/);
  assert.match(checkSearch({query: {status: {option: 'securable'}}}, data).errors.at(-1)!, /matches everything/);
});

test('folders over the live limit are refused; a good set becomes a version 2 workspace with q rows', () => {
  const many = Array.from({length: 21}, (_, i) => ({name: `S${i}`, query: headhunter}));
  assert.match(buildWorkspace([{name: 'Too many', searches: many}], data).errors[0], /21 searches/);
  const ok = buildWorkspace([{name: 'Start', searches: [{name: 'P1 · Headhunter', query: headhunter}]}], data);
  assert.deepEqual(ok.errors, []);
  const folder = (ok.doc!.tree as {kind: string; children: {kind: string; q: string; armed: boolean}[]}[])[0];
  assert.equal(ok.doc!.version, 2);
  assert.equal(folder.kind, 'folder');
  assert.equal(folder.children[0].armed, false);
  assert.deepEqual(JSON.parse(folder.children[0].q), {query: headhunter, sort: {price: 'asc'}});
});

test('build_search_import writes a file only when every search passes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'exile-import-'));
  process.env.EXILE_DESK_EXPORTS = dir;
  process.env.EXILE_DESK_PROFILE = dir;   // trade-data cache inside the temp folder
  const tool = searchImportTools.find(t => t.name === 'build_search_import')!;
  const bad = await tool.runAsync({folders: [{name: 'X', searches: [{name: 'bad', query: {name: 'No Such Unique'}}]}]});
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /"written": false/);
  const good = await tool.runAsync({file_name: 'test pack', folders: [{name: 'X', searches: [{name: 'HH', query: headhunter}]}]});
  assert.notEqual(good.isError, true, good.content[0].text);
  const written = JSON.parse(good.content[0].text).file as string;
  assert.ok(written.startsWith(dir) && written.endsWith('test-pack.json'));
  assert.equal(JSON.parse(readFileSync(written, 'utf8')).version, 2);
});
