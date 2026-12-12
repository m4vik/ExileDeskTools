import type {Step} from './native';
import {actOneRoute} from './actOneRoute.ts';
import {actTwoRoute} from './actTwoRoute.ts';
import {actThreeRoute} from './actThreeRoute.ts';
import {actFourRoute} from './actFourRoute.ts';
import {actFiveRoute, actSixRoute, actFiveTemplate, actSixTemplate, emptyLateActTemplate} from './actFiveSixRoute.ts';
import {interludeRoute} from './interludeRoute.ts';

export const DEFAULT_CAMPAIGN_BUILD = 'Campaign · 1.0 · Acts 1–6';
const earlyActs = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute];
export const FULL_CAMPAIGN_STEPS = [...earlyActs, ...actFiveRoute, ...actSixRoute];

type Draft = {build: string; steps: Step[]};

export function isCampaignDraft(value: unknown): value is Draft {
  if (!value || typeof value !== 'object' || !('build' in value) || typeof value.build !== 'string'
      || !('steps' in value) || !Array.isArray(value.steps)) return false;
  return value.steps.every(step => step && typeof step === 'object'
    && typeof step.name === 'string' && typeof step.zone === 'string' && typeof step.hint === 'string'
    && (step.mini == null || typeof step.mini === 'string')
    && (step.pobActions == null || (Array.isArray(step.pobActions) && step.pobActions.every((action: unknown) =>
      !!action && typeof action === 'object' && 'gem' in action && typeof action.gem === 'string'
      && 'source' in action && typeof action.source === 'string'))));
}

// Hints from the built-in routes before the 1.0 guide update.
const previousHints: Readonly<Record<string, Pick<Step, 'hint' | 'mini'>>> = {
  'Enter the Red Vale': {
    mini: 'Activate waypoint • Follow the river',
    hint: 'Take the Grelwood waypoint. The river helps you find the exit to the Red Vale.',
  },
  'Enter the Grim Tangle': {
    mini: 'Use spikes at the Tree of Souls',
    hint: 'Follow the glowing roots to the Tree of Souls and use the spikes. Orange mushrooms help find the path.',
  },
  'Enter the cemetery': {
    mini: 'Find the cemetery exit',
    hint: 'In the Grim Tangle look for the exit in the direction the zone opens up.',
  },
  'Enter Arastas': {
    mini: 'Collect spikes from Dannig • Sail with Makoru',
    hint: 'If you want the Omniphobia points, return to Freya with the spikes and turn in the reward to Tujen. The Runeseeker via Plunder’s Point can be a separate detour. Then pick Arastas.',
  },
};

function originalPreset(steps: Step[], original: Step[]): boolean {
  return steps.length === original.length && steps.every((step, index) => {
    const expected = original[index];
    if (step.name !== expected.name || step.zone !== expected.zone || step.pobActions?.length) return false;
    const matchesHint = (source: Pick<Step, 'hint' | 'mini'>) =>
      step.hint === source.hint && (step.mini ?? '') === (source.mini ?? '');
    const previous = previousHints[expected.name];
    return matchesHint(expected) || (!!previous && matchesHint(previous));
  });
}

/** Only migrate an untouched built-in draft. Existing runs carry their own immutable step snapshots. */
export function campaignDraft(saved: Draft | null): Draft {
  if (!isCampaignDraft(saved)) return {build: DEFAULT_CAMPAIGN_BUILD, steps: FULL_CAMPAIGN_STEPS};
  const emptyAct5 = emptyLateActTemplate(5);
  const emptyAct6 = emptyLateActTemplate(6);
  if ((saved.build === DEFAULT_CAMPAIGN_BUILD || saved.build === 'Campaign · 1.0 · Acts 5–6 templates') &&
      (originalPreset(saved.steps, FULL_CAMPAIGN_STEPS) || originalPreset(saved.steps, [...earlyActs, ...actFiveTemplate, ...actSixTemplate])
        || originalPreset(saved.steps, [...earlyActs, ...emptyAct5, ...emptyAct6]))) {
    return {build: DEFAULT_CAMPAIGN_BUILD, steps: FULL_CAMPAIGN_STEPS};
  }
  if (saved.build === 'Act 1 · full route' && originalPreset(saved.steps, actOneRoute)) {
    return {build: saved.build, steps: actOneRoute};
  }
  if (saved.build === 'Act 4 · Kingsmarch → Tavakai · 0.5.5' && originalPreset(saved.steps, actFourRoute)) {
    return {build: saved.build, steps: actFourRoute};
  }
  if (saved.build === 'Act 5 · 1.0 template' && (originalPreset(saved.steps, emptyAct5) || originalPreset(saved.steps, actFiveTemplate))) {
    return {build: 'Act 5 · 1.0', steps: actFiveRoute};
  }
  if (saved.build === 'Act 6 · 1.0 template' && (originalPreset(saved.steps, emptyAct6) || originalPreset(saved.steps, actSixTemplate))) {
    return {build: 'Act 6 · 1.0', steps: actSixRoute};
  }
  if (saved.build === 'Campaign to Atlas · 0.5.5' && originalPreset(saved.steps, [...earlyActs, ...interludeRoute])) {
    return {build: DEFAULT_CAMPAIGN_BUILD, steps: FULL_CAMPAIGN_STEPS};
  }
  if (saved.build === 'Interludes · Tavakai → Atlas · 0.5.5' && originalPreset(saved.steps, interludeRoute)) {
    return {build: 'Act 5 · 1.0', steps: actFiveRoute};
  }
  return saved;
}
