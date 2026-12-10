import type {EntityCatalog} from './schema.ts';

const kinds = new Set(['boss', 'npc', 'obj', 'item', 'gem']);
const aliases: Record<string, string> = {
  Beira: 'boss:beira-of-the-rotten-pack',
  Balbala: 'boss:balbala-the-traitor',
  Brambleghast: 'boss:gerung-the-brambleghast',
  'Rotten Druid': 'boss:ervig-the-rotted-druid',
  'Rotted Druid': 'boss:ervig-the-rotted-druid',
  Artificer: 'item:artificers-orb',
  'War Cache': 'obj:faridun-war-cache',
};

/** Match names in plain parts of a hint while keeping the guide author's explicit markup. */
export function campaignHintTagger(entities: EntityCatalog): (text: string) => string {
  const names = new Map<string, string>();
  const add = (name: string, id: string) => {
    const key = name.trim().replace(/’/g, "'").toLowerCase();
    if (key.length >= 3 && !names.has(key)) names.set(key, id);
  };
  for (const [id, entity] of Object.entries(entities)) {
    if (!kinds.has(entity.kind)) continue;
    add(entity.name, id);
    if (entity.kind === 'boss' && /^the /i.test(entity.name)) add(entity.name.slice(4), id);
  }
  for (const [name, id] of Object.entries(aliases)) if (entities[id]) add(name, id);
  if (!names.size) return text => text;
  const alternatives = [...names.keys()].sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]"));
  const tokenOrName = new RegExp(`\\[\\[[^\\n]*?\\]\\]|(?<![\\p{L}\\p{N}_])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  return text => text.replace(tokenOrName, match => {
    const id = names.get(match.replace(/’/g, "'").toLowerCase());
    return id ? `[[${id}|${match}]]` : match;
  });
}
