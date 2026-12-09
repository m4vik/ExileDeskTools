// Folder icon catalog: currencies grouped the way a player looks for them, searchable by name.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { currencyGroups, ART_ICONS } from '../src/lib/iconPicker.js'

const list = [
  { id: 'chaos', name: 'Chaos Orb', icon: '/a.png', category: 'Currency' },
  { id: 'rune', name: 'Iron Rune', icon: '/b.png', category: 'Runes' },
  { id: 'omen', name: 'Omen of Whittling', icon: '/c.png', category: 'Omens' },
  { id: 'zzz', name: 'Weird Thing', icon: '/d.png', category: 'Zebra' },
  { id: 'noicon', name: 'No Icon', category: 'Currency' },
  { id: 'div', name: 'Divine Orb', icon: '/e.png', category: 'Currency' },
]

test('groups follow the player order, unknown groups last, names sorted, no icon no tile', () => {
  const g = currencyGroups(list)
  assert.deepEqual(g.map(([name]) => name), ['Currency', 'Runes', 'Omens', 'Zebra'])
  assert.deepEqual(g[0][1].map(c => c.name), ['Chaos Orb', 'Divine Orb'])
})

test('the search narrows by name, case-insensitively', () => {
  assert.deepEqual(currencyGroups(list, 'ORB').flatMap(([, items]) => items.map(c => c.id)), ['chaos', 'div'])
  assert.deepEqual(currencyGroups(list, 'nothing'), [])
})

test('bundled game art exists for every catalog item', async () => {
  const { existsSync } = await import('node:fs')
  for (const a of ART_ICONS) assert.ok(existsSync(new URL(`../public/regex-art/${a.file}`, import.meta.url)), a.file)
})
