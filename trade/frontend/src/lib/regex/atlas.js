// ExileDesk's Atlas view of a mod list (ported from exile-desk src/regexData.ts): which side of the
// item a mod rolls on (Prefix / Suffix, with the affix name) and which theme it belongs to, so a long
// list reads as a few short sections. Pure: the regex itself still comes from the shipped tables.
//
// atlas-affixes.json keys are the poe2db mod lines in lower case with rolled ranges, "(30-40)%";
// the tables write rolls as "#". Both fold to the same key here. The verified table supplements
// the old catalog using the PoE2DB waystone/tablet pages and the seven base relic pages.
import affixes from './atlas-affixes.json' with { type: 'json' }
import verifiedAffixes from './atlas-verified-affixes.json' with { type: 'json' }

const KIND_GROUP = { waystone: 'waystones', tablet: 'tablets', relic: 'relics' }

const fold = (s) => String(s).toLowerCase()
  .replace(/[[\]]/g, '')
  .replace(/\([+−-]?\d+(?:[.,]\d+)?\s*[-–—]\s*[+−-]?\d+(?:[.,]\d+)?\)|\d+(?:[.,]\d+)?|#/g, '#')
  .replace(/\+/g, '')
  .replace(/−/g, '-')
  .replace(/’/g, "'")
  .replace(/\s+%/g, '%')
  .replace(/\s+/g, ' ')
  .trim()

const index = Object.fromEntries(Object.entries(KIND_GROUP).map(([kind, group]) => {
  const rows = new Map()
  for (const [line, row] of Object.entries(affixes[group] || {})) {
    if (['Prefix', 'Suffix', 'Both'].includes(row.side)) rows.set(fold(line), row)
  }
  return [kind, rows]
}))

/** The documented affix side, or null when the source has no matching row. */
export function affixOf(kind, mod) {
  const verified = verifiedAffixes[kind]?.[mod.id]
  if (verified) return verified
  const rows = index[kind]
  if (!rows) return null
  // A table row can carry both wordings of a mod ("… in Map ~ …").
  for (const part of String(mod.text).split(' ~ ')) {
    const row = rows.get(fold(part)) ?? rows.get(fold(part.split(' | ')[0]))
    if (row) return row.name ? { side: row.side, name: row.name } : { side: row.side }
  }
  return null
}

const LOOT = /rarity of items|quantity|gold|chests?|waystone|logbook|artifact|verisium|hiveblood|crystal|strongbox|essence|shrine|currency|simulacrum|splinter/i
const MECHANICS = [
  ['Ritual', /ritual|tribute|favour/i],
  ['Breach', /breach|hive|clasped hand/i],
  ['Delirium', /delirium|deliri|simulacrum|fog/i],
  ['Expedition', /expedition|remnant|logbook|explosive|artifact/i],
  ['Abyss', /abyss/i],
  ['Vaal beacons', /vaal beacon|crystal/i],
  ['Overseer', /overseer/i],
  ['Irradiated', /irradiated/i],
  ['Temple', /temple/i],
]

/** The theme a mod is listed under. */
export function themeOf(kind, mod) {
  const text = String(mod.text)
  if (kind === 'relic') {
    for (const [name, re] of RELIC_THEMES) if (re.test(text)) return name
    return 'Survival'
  }
  if (kind === 'tablet') {
    for (const [name, re] of MECHANICS) if (re.test(text)) return name
    return LOOT.test(text) ? 'Loot and rewards' : 'Monsters and experience'
  }
  if (/^players|player resist|flask|recovery rate|cooldown/i.test(text)) return 'Weaken the player'
  if (/cursed|patches of/i.test(text)) return 'Curses and ground'
  if (LOOT.test(text)) return 'Loot and rewards'
  if (/pack size|monster packs|rare monsters|magic monsters|monster rarity|additional .*monsters|experience|abyss/i.test(text)) return 'Monsters and experience'
  if (/life|resistances$|armoured|evasive|energy shield|threshold|effect of curses|reduced extra damage|stun buildup/i.test(text)) return 'Monster durability'
  return 'Monster damage'
}

const RELIC_THEMES = [
  ['Honour', /honour/i],
  ['Sacred Water', /sacred water/i],
  ['Keys, rooms and relics', /keys?|rooms?|relics|merchant|trial map|floor/i],
  ['Monsters and bosses', /monsters|bosses|traps/i],
]

export const THEME_ORDER = [...RELIC_THEMES.map(([name]) => name), 'Survival', 'Loot and rewards', 'Monsters and experience', ...MECHANICS.map(([name]) => name),
  'Monster damage', 'Monster durability', 'Curses and ground', 'Weaken the player']

/** The atlas annotation for each modifier row. */
export function annotate(kind, mods, priority = () => 0) {
  return new Map(mods.map(m => {
    const a = affixOf(kind, m)
    return [m.id, { side: a?.side || null, name: a?.name || null, theme: themeOf(kind, m), priority: priority(kind, m.text) }]
  }))
}
