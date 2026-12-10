import atlas from './gemIconAtlas.json' with {type: 'json'};

const key = (name: string) => name.normalize('NFKC').trim().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').toLowerCase();
const icons = new Map(Object.entries(atlas).map(([name, slot]) => [key(name), slot]));

// The 1.0 names refer to these existing skills in the source art indexes.
const renamed = {
  'Galvanic Rounds': 'Shockburst Rounds',
  'Shockburst Shards': 'Galvanic Shards',
  'Projected Mirage': 'Mirage Archer',
};
for (const [current, previous] of Object.entries(renamed)) {
  const slot = icons.get(key(previous));
  if (slot !== undefined && !icons.has(key(current))) icons.set(key(current), slot);
}

export function gemIconSlot(name: string): number | undefined {
  const normalized = key(name).replace(/\s*\((?:gem )?(?:level|lv\.?)\s*\d+\)$/, '');
  return icons.get(normalized) ?? icons.get(normalized.replace(/\s+(?:support|skill gem|spirit gem)$/, ''));
}
