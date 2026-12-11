import type {Step} from './native';
import {actOneRoute} from './actOneRoute.ts';
import {actTwoRoute} from './actTwoRoute.ts';
import {actThreeRoute} from './actThreeRoute.ts';
import {actFourRoute} from './actFourRoute.ts';
import {actFiveTemplate, actSixTemplate, emptyLateActTemplate} from './actFiveSixRoute.ts';
import {interludeRoute} from './interludeRoute.ts';

export const DEFAULT_CAMPAIGN_BUILD = 'Campaign · 1.0 · Acts 5–6 templates';
const earlyActs = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute];
export const FULL_CAMPAIGN_STEPS = [...earlyActs, ...actFiveTemplate, ...actSixTemplate];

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

function originalPreset(steps: Step[], original: Step[]): boolean {
  return steps.length === original.length && steps.every((step, index) => {
    const expected = original[index];
    return step.name === expected.name && step.zone === expected.zone && step.hint === expected.hint
      && (step.mini ?? '') === (expected.mini ?? '') && !step.pobActions?.length;
  });
}

/** Only migrate an untouched built-in draft. Existing runs carry their own immutable step snapshots. */
export function campaignDraft(saved: Draft | null): Draft {
  if (!isCampaignDraft(saved)) return {build: DEFAULT_CAMPAIGN_BUILD, steps: FULL_CAMPAIGN_STEPS};
  const emptyAct5 = emptyLateActTemplate(5);
  const emptyAct6 = emptyLateActTemplate(6);
  if (saved.build === DEFAULT_CAMPAIGN_BUILD && originalPreset(saved.steps, [...earlyActs, ...emptyAct5, ...emptyAct6])) {
    return {build: DEFAULT_CAMPAIGN_BUILD, steps: FULL_CAMPAIGN_STEPS};
  }
  if (saved.build === 'Act 5 · 1.0 template' && originalPreset(saved.steps, emptyAct5)) {
    return {build: saved.build, steps: actFiveTemplate};
  }
  if (saved.build === 'Act 6 · 1.0 template' && originalPreset(saved.steps, emptyAct6)) {
    return {build: saved.build, steps: actSixTemplate};
  }
  if (saved.build === 'Campaign to Atlas · 0.5.5' && originalPreset(saved.steps, [...earlyActs, ...interludeRoute])) {
    return {build: DEFAULT_CAMPAIGN_BUILD, steps: FULL_CAMPAIGN_STEPS};
  }
  if (saved.build === 'Interludes · Tavakai → Atlas · 0.5.5' && originalPreset(saved.steps, interludeRoute)) {
    return {build: 'Act 5 · 1.0 template', steps: actFiveTemplate};
  }
  return saved;
}
