// The merged Regex tab (Exile Desk's Atlas folded into Trade's): the Must have (BIS) column, Exclude
// on tablets, relics as a kind, and the Atlas presets.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { generate, query, merge } from '../src/lib/regex/index.js'
import { PRESETS, applyPreset } from '../src/lib/regex/presets.js'
import { annotate } from '../src/lib/regex/atlas.js'

const table = (kind) => JSON.parse(fs.readFileSync(new URL(`../src/data/regex/${kind}.json`, import.meta.url), 'utf8'))
const W = table('waystone'), T = table('tablet'), R = table('relic')
const find = (t, re) => t.mods.find(m => re.test(m.text))

test('must-have mods are each their own term, even with Include on any', () => {
  const a = find(W, /Extra Chaos/), b = find(W, /maximum Player Resistances/), c = find(W, /Cursed with Enfeeble/)
  const cfg = { ...merge(null).waystone, wantMode: 'any', must: [{ id: a.id, min: 0 }, { id: b.id, min: 0 }], want: [{ id: c.id, min: 0 }] }
  const s = generate('waystone', cfg, W)
  assert.ok(s.includes(`"${a.regex}"`) && s.includes(`"${b.regex}"`), s)
  const q = query('waystone', cfg, W).query.stats
  assert.equal(q.filter(g => g.type === 'count').length, 3, 'two must groups + one include group')
})

test('tablets can exclude mods now, in the string and the trade search', () => {
  const m = find(T, /Pack Size in Map/)
  const cfg = { ...merge(null).tablet, avoid: [m.id] }
  assert.ok(generate('tablet', cfg, T).includes(`"!${m.regex}"`))
  assert.ok(query('tablet', cfg, T).query.stats.some(g => g.type === 'not'))
})

test('relics: a string and a sanctum.relic trade search', () => {
  const m = find(R, /maximum Honour$/)
  const cfg = { ...merge({ kind: 'relic' }).relic, must: [{ id: m.id, min: 10 }] }
  const s = generate('relic', cfg, R)
  assert.ok(s.startsWith('"') && s.length > 3, s)
  const q = query('relic', cfg, R)
  assert.equal(q.query.filters.type_filters.filters.category.option, 'sanctum.relic')
  assert.ok(q.query.stats[0].filters.some(f => f.id.startsWith('sanctum.') && f.value?.min === 10))
  assert.equal(merge({ kind: 'relic' }).kind, 'relic')
})

test('relic mods are grouped into relic themes', () => {
  const themes = new Set(annotate('relic', R.mods).values().map(a => a.theme))
  assert.ok(themes.has('Honour') && themes.has('Sacred Water'), [...themes].join(', '))
})

test('presets: quick starts move matching mods into their column, ready-made searches set tier and yields', () => {
  const noCurses = PRESETS.waystone.find(p => p.label === 'No curses')
  const cursed = W.mods.filter(m => /periodically Cursed/.test(m.text)).map(m => m.id)
  const base = { ...merge(null).waystone, want: [{ id: cursed[0], min: 0 }] }
  const next = applyPreset(base, noCurses, W)
  assert.deepEqual([...next.avoid].sort(), [...cursed].sort())
  assert.equal(next.want.length, 0, 'a mod sits in one column only')

  const t16 = PRESETS.waystone.find(p => p.label === 'T16 · 100%+ drop · 80% monster rarity')
  const set = applyPreset(merge(null).waystone, t16, W)
  assert.deepEqual(set.tier, { min: 16, max: 16 })
  assert.equal(set.dropChance, 100)
  const q = query('waystone', set, W).query
  assert.equal(q.filters.map_filters.filters.map_bonus.min, 100)
  assert.ok(q.stats.some(g => g.filters.some(f => f.id === 'explicit.stat_4142653832' && f.value.min === 80)))

  for (const [kind, list] of Object.entries(PRESETS)) {
    for (const p of list) for (const [re] of p.mods || []) assert.ok(table(kind).mods.some(m => re.test(m.text)), `${kind} preset ${p.label} matches no mod`)
  }
})
