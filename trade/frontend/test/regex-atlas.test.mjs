// Trading → Regex in ExileDesk's Atlas look: sides come from atlas-affixes.json, never guessed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { affixOf, themeOf, annotate, THEME_ORDER } from '../src/lib/regex/atlas.js'

const table = (k) => JSON.parse(readFileSync(new URL(`../src/data/regex/${k}.json`, import.meta.url)))

test('known tablet and waystone mods get their side and affix name', () => {
  assert.deepEqual(affixOf('tablet', { text: 'Map has #% increased Magic Monsters' }), { side: 'Prefix', name: 'Teeming' })
  const ways = table('waystone').mods.map(m => affixOf('waystone', m)).filter(Boolean)
  assert.ok(ways.length >= 25, `waystone sides: ${ways.length}`)
  assert.ok(ways.every(a => a.side === 'Prefix' || a.side === 'Suffix'))
})

test('an unknown mod has no side instead of a guessed one', () => {
  assert.equal(affixOf('waystone', { text: 'Nothing like this exists' }), null)
  assert.equal(affixOf('relic', { text: 'anything' }), null)
})

test('every shipped mod lands in a known theme', () => {
  for (const kind of ['waystone', 'tablet']) {
    const notes = annotate(kind, table(kind).mods)
    assert.equal(notes.size, table(kind).mods.length)
    for (const n of notes.values()) assert.ok(THEME_ORDER.includes(n.theme), n.theme)
  }
  assert.equal(themeOf('waystone', { text: '#% increased Pack Size in Map' }), 'Monsters and experience')
  assert.equal(themeOf('tablet', { text: 'Ritual Altars in Map allow rerolling Favours # additional time' }), 'Ritual')
})
