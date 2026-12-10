// "Where am I in the campaign, and what do I do here" — one answer for every surface.
//
// The Campaign page, the mini guide and the info bars used to work this out three ways: the page took the
// running timer's step and the Client.txt zone, the mini guide showed the step's short `mini` line for the
// route's zone, and the info bars showed the generic guide's lines for whichever visit of the zone they
// matched. The same moment could read as three different places (a town between two visits, a hub like the
// Valley of the Titans). Now each surface takes the step from `useCampaignNow` (the shared campaign position)
// and draws it with `CampaignStepBrief`: the step's instruction, the zone's objectives, the build's notes and
// the zone's rewards and skips, with less of it in the mini guide.
import {useMemo, type ReactNode} from 'react';
import {classifyStepKind, type StepKind} from '../shared/campaignTracker';
import {rewardsAt, tricksAt} from '../shared/campaignGuide';
import {useCampaignPosition, type PositionArgs} from './campaignPosition';
import {BuildZoneLines} from './buildNow';
import {RewardChips, RewardLine, TrickList, useGuideMode} from './campaignRewardHint';
import {HudStepHint} from './hudStepHint';
import {ZoneObjectiveLines, ZoneObjectives} from './zoneObjectives';
import {StepKindIcon} from './gameIcons';
import {HintText, useCampaignTagger} from './hintText';
import {splitCampaignHint} from '../shared/campaignStarters';
import {displayZone} from './actOneRoute';
import type {Step} from './native';
import './campaignGuide.css';

/**
 * The area the player stands in: a zone picked by hand, else the Client.txt zone, else the zone the route says
 * the step is played in. Objectives, rewards and skips follow it, as on the Campaign page.
 */
export function campaignArea(pinned: string | null | undefined, observed: string | null | undefined, routeHere: string | null | undefined): string {
  return (pinned || observed || routeHere || '').trim();
}

export type CampaignNow = ReturnType<typeof useCampaignNow>;

/** The shared campaign position plus what every surface derives from it. */
export function useCampaignNow(args: PositionArgs) {
  const {position, start, setCursor} = useCampaignPosition(args);
  const {steps} = args;
  return useMemo(() => {
    const index = position?.stepIndex ?? 0;
    const step: Step | undefined = steps[index] as Step | undefined;
    const next: Step | undefined = steps[index + 1] as Step | undefined;
    const kind: StepKind = step ? classifyStepKind(step) : 'zone';
    const here = campaignArea(args.pinned, args.observed, position?.here);
    return {position, start, setCursor, steps, index, step, next, kind, here};
  }, [position, start, setCursor, steps, args.pinned, args.observed]);
}

/** Step name with its kind icon (boss, town, waypoint…), the Campaign page's "Now" line. */
export function CampaignStepLine({step, size = 15, label}: {step?: Step; size?: number; label?: string}) {
  if (!step) return null;
  const kind = classifyStepKind(step);
  return <div className="campaign-step-line"><StepKindIcon kind={kind} size={size}/><span>{label ?? step.name}</span>
    {step.zone && label === undefined && !step.name.includes(displayZone(step.zone)) && <small>→ {displayZone(step.zone)}</small>}</div>;
}

/**
 * The guide for one step, drawn the same way everywhere:
 * - `page` (Campaign): the step hint with its gem actions, objectives folded, build notes, rewards and skips in detail;
 * - `bar` (info bar): the step instruction, open objectives, reward and skip chips (build notes have their own column);
 * - `mini` (mini guide): the caller's short lines instead of the hint, open objectives, build notes, the top rewards.
 */
export function CampaignStepBrief({steps, index, start, here, variant, children}: {
  steps: readonly Step[]; index: number; start: string; here: string; variant: 'page' | 'bar' | 'mini'; children?: ReactNode;
}) {
  const [mode] = useGuideMode();
  const tag = useCampaignTagger();
  const rewards = useMemo(() => here ? rewardsAt(here) : [], [here]);
  const tricks = useMemo(() => here ? tricksAt(here) : [], [here]);
  const page = variant === 'page', bar = variant === 'bar', mini = variant === 'mini';
  const shownRewards = page ? rewards : rewards.slice().sort((a, b) => rank(a.pick) - rank(b.pick)).slice(0, 3);
  const shownTricks = page ? tricks : tricks.slice(0, 1);
  const instruction = bar ? splitCampaignHint(steps[index]?.hint ?? '').instruction : '';
  const guideOn = mode !== 'off';
  return <div className="campaign-brief" data-variant={variant}>
    {page && <HudStepHint at={{steps, index}}/>}
    {bar && instruction && <p className="campaign-brief-hint"><HintText text={tag(instruction)} campaign/></p>}
    {children}
    {/* The starter tip and the build's own line for this step, as on the Campaign page. The info bar's gem row and
        the mini guide's short lines already cover the instruction and gems, so only these parts are drawn here. */}
    {!page && <div className="campaign-brief-build"><HudStepHint at={{steps, index}} instruction={false} gems={false}/></div>}
    {guideOn && here && (mini
      ? <ZoneObjectiveLines zone={here} tag={tag} limit={4} except={steps[index]?.name}/>
      : <ZoneObjectives zone={here} inline={!page} compact={!page} limit={page ? undefined : 3}/>)}
    {!bar && <BuildZoneLines steps={steps} index={index} start={start}/>}
    {/* Mini guide: rewards as Exile UI-style lines (picture + name), no chips. */}
    {mini && guideOn && (shownRewards.length > 0 || shownTricks.length > 0) && <ul className="objective-lines mini-rewards">
      {shownRewards.map(item => <li key={item.reward + item.task}><RewardLine item={item}/></li>)}
      {shownTricks.map(trick => <li key={trick.title}><span className="trick-line" data-type={trick.type} title={trick.how}>
        <span className="trick-line-mark">{trick.type === 'skip' ? '⚡ Skip' : '➜ Route'}</span><b>{trick.title}</b>{trick.saves && <small>{trick.saves}</small>}</span></li>)}
    </ul>}
    {!mini && guideOn && (shownRewards.length > 0 || shownTricks.length > 0) && <div className="run-here-rewards">
      {page && <small>{shownRewards.length ? 'Rewards' : 'Skips'} in zone{here ? ' · ' + displayZone(here).replace(/ \([^)]*\)$/, '') : ''}</small>}
      <RewardChips items={shownRewards} mode={mode} detailed={page}/>
      <TrickList items={shownTricks} mode={mode} detailed={page}/>
    </div>}
  </div>;
}

const rank = (pick: string) => pick === 'core' ? 0 : pick === 'useful' ? 1 : 2;
