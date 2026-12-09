import type {Step} from './native';

// Manual milestones until Client.txt zone names and the quest sequence are confirmed.
const template = (act: 5 | 6): Step[] => [{
  name: `Act ${act} · Manual template`,
  zone: '',
  mini: 'Manual split · route pending',
  hint: `Act ${act} is a template. Add confirmed destinations in the route editor, or split manually after finishing the act. Optional quest rewards await verification.`,
}];

export const actFiveTemplate = template(5);
export const actSixTemplate = template(6);
