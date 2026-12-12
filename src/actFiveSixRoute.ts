import type {Step} from './native';

import generic from '../shared/guideData/genericRoute.json' with {type: 'json'};
import type {ZoneGuide} from '../shared/guide/schema.ts';

// Only story zones carry a next destination. Side trips and the three parallel
// rescues are tracked by zone hints without imposing a split order.
const zones: ZoneGuide[] = generic.acts.filter(a => a.id === 'act5' || a.id === 'act6').flatMap(a => a.zones as ZoneGuide[]);
function storyStep(act: number, zone: string, lines: string[]): Step {
  const hint = lines.join(' ').replace(/[[[^|]+|([^]]+)]]/g, '$1');
  return {name: 'Act ' + act + ' · ' + zone, zone, hint,
    mini: lines.find(line => !line.startsWith('(Optional)'))?.replace(/[[[^|]+|([^]]+)]]/g, '$1')};
}
const story = zones.flatMap(z => z.next ? [storyStep(z.areaId === 'G5_16' || z.areaId?.startsWith('G6_') ? 6 : 5, z.next, z.steps)] : []);
export const actFiveRoute: Step[] = [
  storyStep(5, 'Oriath Harbour', ['After Tavakai, speak to the Hooded One and travel to Oriath Harbour.']),
  ...story.filter(s => s.name.startsWith('Act 5')),
];
export const actSixRoute = story.filter(s => s.name.startsWith('Act 6'));

// Exact legacy snapshots for migration of untouched presets only.
export const emptyLateActTemplate = (act: 5 | 6): Step[] => [{
  name: `Act ${act} · Manual template`,
  zone: '',
  mini: 'Manual split · route pending',
  hint: `Act ${act} is a template. Add confirmed destinations in the route editor, or split manually after finishing the act. Optional quest rewards await verification.`,
}];


export const actFiveTemplate: Step[] = [{
  name: 'Act 5 · Manual template',
  zone: '',
  mini: 'Oriath · Dear Veronica • Restoring the Supply • The Blighted',
  hint: 'Follow the story through Oriath. Check the quest log for Dear Veronica {Book of Specialisation}, Restoring the Supply {Mysterious Vial}, Pinned Down {Boots · item level 44}, Pleasure and Pain {5 Rogue’s Markers}, and The Blighted {Skill Gem Lv14}. Also check the Blighted Crypt for Gemcrust Skull {+40 Spirit} (datamine; drop source pending). Rewards from PoE2DB. Split manually when Act 6 starts.',
}];

export const actSixTemplate: Step[] = [{
  name: 'Act 6 · Manual template',
  zone: '',
  mini: 'Oriana’s Dream • Nexus of Nightmare',
  hint: 'Follow The Edge of Oblivion through the dreams. Check Oriana, the Fractured and The Beast for {Book of Specialisation}. Both books appear in the Act 6 files (PoE2DB). Split manually when the campaign is complete.',
}];
