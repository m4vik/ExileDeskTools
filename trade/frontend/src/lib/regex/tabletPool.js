// Which tablet types a modifier can roll on. A Precursor Tablet rolls the common pool (pack size,
// rarity, shrines, strongboxes …) plus the mods of its own mechanic: a Temple tablet never shows a
// Ritual or Breach line, and an Irradiated tablet has no mechanic mods at all. The table carries no
// type field, so the mechanic is read off the mod text; the rules mirror the tags in Exile Desk's
// Atlas catalog (src/poe2Catalog.json: abyss, breach, delirium, ritual, expedition,
// incursion = Temple, map_boss = Overseer, default = common). Pure; test/regex-tablet-pool.test.mjs.

const RULES = [
  ['abyss', /abyss/i],
  ['breach', /breach|hive|wombgift|vruun|clasped hand/i],
  ['delirium', /deliri|simulacrum|fracturing mirror|mirror ?shards/i],
  ['ritual', /ritual|favours?\b|tribute/i],
  ['expedition', /expedition|runic|verisium|logbook/i],
  ['temple', /vaal beacon/i],
  ['overseer', /map boss|powerful map bosses/i],
]

/** The tablet type that owns a mod, or null for a common mod every tablet can roll. */
export function tabletKindOf(mod) {
  // A row can carry several wordings ("… ~ …"); the first is the canonical one. The common
  // "additional Shrine" rows list a Map Boss wording as an alias, which must not make them Overseer-only.
  const text = String(mod?.text ?? '').split(' ~ ')[0]
  for (const [kind, re] of RULES) if (re.test(text)) return kind
  return null
}

/** The picked type keys, or [] when none or every one is picked (= any tablet). */
export function pickedKinds(type, kinds) {
  const on = (kinds || []).filter(k => type?.[k.key]).map(k => k.key)
  return on.length && on.length < (kinds || []).length ? on : []
}

/**
 * The mods that can roll on at least one picked type. With no type picked (or all of them) the
 * whole table comes back, the same array, so a memoised list keeps its identity. `keep` (ids) are
 * always kept so a mod picked earlier can still be seen and removed after narrowing the types.
 */
export function tabletPool(mods, type, kinds, keep = new Set()) {
  const on = pickedKinds(type, kinds)
  if (!on.length) return mods
  return mods.filter(m => {
    const kind = tabletKindOf(m)
    return kind === null || on.includes(kind) || keep.has(m.id)
  })
}
