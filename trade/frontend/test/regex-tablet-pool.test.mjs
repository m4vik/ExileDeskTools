// Trading → Regex, tablets: picking a type narrows the mod lists to what can roll on that type.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tabletKindOf, tabletPool, pickedKinds } from '../src/lib/regex/tabletPool.js'

const table = JSON.parse(readFileSync(new URL('../src/data/regex/tablet.json', import.meta.url)))
const none = Object.fromEntries(table.kinds.map(k => [k.key, false]))
const only = (...keys) => ({ ...none, ...Object.fromEntries(keys.map(k => [k, true])) })
const texts = (mods) => mods.map(m => m.text)

test('every mechanic owns some mods and Irradiated owns none', () => {
  const owned = new Set(table.mods.map(tabletKindOf).filter(Boolean))
  for (const k of table.kinds.map(k => k.key).filter(k => k !== 'irradiated')) assert.ok(owned.has(k), k)
  assert.ok(!owned.has('irradiated'))
})

test('a Temple tablet shows Vaal Beacon mods and the common pool, never Ritual or Breach', () => {
  const pool = texts(tabletPool(table.mods, only('temple'), table.kinds))
  assert.ok(pool.some(t => /Vaal Beacon/.test(t)))
  assert.ok(pool.includes('#% increased Pack Size in Map'))
  assert.ok(!pool.some(t => /Ritual|Breach|Abyss|Delirium|Expedition/.test(t)))
})

test('an Irradiated tablet shows only the common pool', () => {
  const pool = tabletPool(table.mods, only('irradiated'), table.kinds)
  assert.ok(pool.length > 10)
  assert.ok(pool.every(m => tabletKindOf(m) === null))
})

test('several types show the union; none or all show the whole table', () => {
  const pool = texts(tabletPool(table.mods, only('ritual', 'abyss'), table.kinds))
  assert.ok(pool.some(t => /Ritual/.test(t)) && pool.some(t => /Abyss/.test(t)))
  assert.ok(!pool.some(t => /Vaal Beacon/.test(t)))
  assert.equal(tabletPool(table.mods, none, table.kinds), table.mods)
  const all = Object.fromEntries(table.kinds.map(k => [k.key, true]))
  assert.equal(tabletPool(table.mods, all, table.kinds), table.mods)
  assert.deepEqual(pickedKinds(all, table.kinds), [])
})

test('a mod picked before narrowing stays visible so it can be removed', () => {
  const ritual = table.mods.find(m => tabletKindOf(m) === 'ritual')
  const pool = tabletPool(table.mods, only('temple'), table.kinds, new Set([ritual.id]))
  assert.ok(pool.includes(ritual))
})

test('the common Shrine row is not Overseer-only because of its Map Boss alias', () => {
  const shrine = table.mods.find(m => m.text.startsWith('Map contains an additional Shrine'))
  assert.equal(tabletKindOf(shrine), null)
})
