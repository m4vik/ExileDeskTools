import affixes from './atlasAffixes.json';

export type ModGroup = 'tablets' | 'waystones' | 'relics';
export type Affix = {side: 'Prefix' | 'Suffix'; name?: string; perks: string[]};

const perkNames: [RegExp, string][] = [
  [/^(\d+)% more Pack size$/i, '+$1% pack size'],
  [/^(\d+)% more Waystones found in Area$/i, '+$1% Waystones'],
  [/^(\d+)% more Rarity of Items found in this Area$/i, '+$1% item rarity'],
  [/^Monsters have (\d+)% more Effectiveness$/i, '+$1% monster effectiveness'],
  [/^(\d+)% more Magic and Rare Monsters$/i, '+$1% magic and rare monsters'],
];

function perk(text: string) {
  for (const [pattern, label] of perkNames) if (pattern.test(text)) return text.replace(pattern, label);
  return text;
}

export function affixFor(group: ModGroup, text: string): Affix | undefined {
  if (group === 'relics') return;
  const rows = affixes[group] as Record<string, {side: string; bonus: string; name?: string}>;
  const row = rows[text.toLowerCase().replace(/[[\]]/g, '')];
  if (!row || (row.side !== 'Prefix' && row.side !== 'Suffix')) return;
  return {side: row.side, name: row.name, perks: row.bonus ? row.bonus.split(' · ').map(perk) : []};
}

/** The catalog tag of each tablet base's own mechanic mods; every tablet also rolls the `default` pool.
 *  Irradiated has no mechanic mods of its own. Trade mirrors this in trade/frontend/src/lib/regex/tabletPool.js. */
export const tabletTags: Record<string, string> = {
  'Abyss Tablet': 'abyss', 'Breach Tablet': 'breach', 'Delirium Tablet': 'delirium',
  'Expedition Tablet': 'expedition', 'Irradiated Tablet': 'irradiated',
  'Overseer Tablet': 'map_boss', 'Ritual Tablet': 'ritual', 'Temple Tablet': 'incursion',
};

/** The tablet base whose mechanic a mod belongs to, or undefined for a common mod. */
export function tabletBaseOf(tags: string[]): string | undefined {
  if (tags.includes('default')) return;
  return Object.keys(tabletTags).find(base => tags.includes(tabletTags[base]));
}

/** The mods that can roll on one tablet base; '' (all tablets) keeps every mod. */
export function modsForTablet<T extends {tags: string[]}>(mods: T[], base: string): T[] {
  if (!base) return mods;
  return mods.filter(mod => mod.tags.includes('default') || mod.tags.includes(tabletTags[base]));
}

const lootPattern = /rarity of items|quantity|gold|chests?|waystone|logbook|artifact|verisium|hiveblood|crystal|strongbox|essence|shrine|currency|simulacrum|splinter/i;

/** Groups mods by what a player is looking for, so a long list reads as a few short sections. */
export function modTheme(group: ModGroup, text: string, tags: string[]): string {
  if (group === 'tablets') {
    if (!tags.includes('default')) return 'mechanic';
    return lootPattern.test(text) ? 'Loot and rewards' : 'Monsters and experience';
  }
  if (group === 'waystones') {
    if (/^players|player resist|flask|recovery rate|cooldown/i.test(text)) return 'Weaken the player';
    if (/cursed|patches of/i.test(text)) return 'Curses and ground';
    if (/life|resistances$|armoured|evasive|energy shield|threshold|effect of curses|reduced extra damage|stun buildup/i.test(text)) return 'Monster durability';
    return 'Monster damage';
  }
  return 'Relic mods';
}

export const themeOrder = ['Loot and rewards', 'Monsters and experience', 'mechanic', 'Monster damage', 'Monster durability',
  'Curses and ground', 'Weaken the player', 'Relic mods'];

export const modeLabels = {
  required: {short: 'Must', long: 'Required — must be on the item'},
  any: {short: 'Any', long: 'One of the group — any ticked mod is enough'},
  exclude: {short: 'Not', long: 'Exclude — items with this mod will not be highlighted'},
} as const;
