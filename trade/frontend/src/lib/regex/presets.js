// Ready-made starts for the Regex tab, from Exile Desk's Atlas: its quick starts (mark the mods a
// common goal needs) and its ready-made waystone trade searches (tier, drop chance, yields). Pure:
// applyPreset(kind, cfg, preset, table) returns the next settings for that kind; nothing else moves.

// `mods`: [pattern, column] — every table mod whose text matches goes into that column
// ('must' = must have, 'want' = include, 'avoid' = exclude); `set`: plain settings to overwrite.
export const PRESETS = {
  waystone: [
    { label: 'No curses', hint: 'Exclude every "Players are periodically Cursed" mod', mods: [[/periodically Cursed/i, 'avoid']] },
    { label: 'No extra chaos damage', hint: 'Exclude "Monsters deal % of Damage as Extra Chaos"', mods: [[/Extra Chaos/i, 'avoid']] },
    { label: 'No −max resistances', hint: 'Exclude "-% maximum Player Resistances"', mods: [[/maximum Player Resistances/i, 'avoid']] },
    ...[
      [15, 110, { monsterEffect: 40 }, '40% effectiveness'],
      [15, 110, { monsterEffect: 70 }, '70% effectiveness'],
      [15, 110, { monsterEffect: 25, monsterRarity: 25, itemRarity: 25, packSize: 20 }, '25% everything'],
      [16, 100, { monsterEffect: 50 }, '50% effectiveness'],
      [16, 100, { monsterRarity: 80 }, '80% monster rarity'],
      [16, 110, { monsterEffect: 40 }, '40% effectiveness'],
      [16, 110, { monsterEffect: 15, monsterRarity: 15, itemRarity: 15, packSize: 15 }, '15% everything'],
    ].map(([tier, drop, yields, what]) => ({
      label: `T${tier} · ${drop}%+ drop · ${what}`,
      hint: `Tier ${tier}, waystone drop chance ${drop}%+, ${what} — also a ready trade search`,
      group: 'trade',
      set: { tier: { min: tier, max: tier }, dropChance: drop, itemRarity: 0, packSize: 0, monsterEffect: 0, monsterRarity: 0, ...yields },
    })),
  ],
  tablet: [
    { label: 'Waystone drops', hint: 'Must have "increased Quantity of Waystones found in Map"', mods: [[/Quantity of Waystones found in Map/i, 'must']] },
    { label: 'Item rarity', hint: 'Must have "increased Rarity of Items found in Map"', mods: [[/Rarity of Items found in Map/i, 'must']] },
    { label: 'Farming · any of three', hint: 'Include rarity, pack size or waystones, any one', set: { wantMode: 'any' },
      mods: [[/Rarity of Items found in Map|Pack Size in Map|Quantity of Waystones found in Map/i, 'want']] },
  ],
  relic: [
    { label: 'Honour', hint: 'Include every Honour mod, any one', set: { wantMode: 'any' }, mods: [[/honour/i, 'want']] },
    { label: 'Sacred Water', hint: 'Include every Sacred Water mod, any one', set: { wantMode: 'any' }, mods: [[/sacred water/i, 'want']] },
  ],
}

const COLUMNS = ['must', 'want', 'avoid']

/** The kind's settings with the preset applied: its plain settings set, its mods moved into their column. */
export function applyPreset(cfg, preset, table) {
  const next = { ...cfg, ...structuredClone(preset.set || {}) }
  const lists = Object.fromEntries(COLUMNS.map(c => [c, c === 'avoid' ? [...(cfg.avoid || [])] : (cfg[c] || []).map(x => ({ ...x }))]))
  for (const [pattern, column] of preset.mods || []) {
    for (const m of table.mods) {
      if (!pattern.test(m.text)) continue
      // A mod sits in one column: take it out of the others first.
      for (const c of COLUMNS) lists[c] = lists[c].filter(x => (c === 'avoid' ? x : x.id) !== m.id)
      lists[column].push(column === 'avoid' ? m.id : { id: m.id, min: 0 })
    }
  }
  for (const c of COLUMNS) if (c in cfg || lists[c].length) next[c] = lists[c]
  return next
}
