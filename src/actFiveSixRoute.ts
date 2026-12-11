import type {Step} from './native';

// Manual milestones until Client.txt zone names and the quest sequence are confirmed.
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
