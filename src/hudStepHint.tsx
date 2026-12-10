import {RandomGemPlan} from './randomGemPlan';
import {BuildLinks, buildLinksFor, useShownBuild} from './buildNow';
import React, {useEffect, useState} from 'react';
import {tagStepActs} from '../shared/campaignTracker';
import {splitCampaignHint} from '../shared/campaignStarters';
import {starterPicked, useGuideState} from './guideStore';
import {gemProgress, linksAt, type GemAction} from '../shared/gemProgress';
import {actionReadiness, stepHere} from '../shared/guide/position';
import {Gem} from './gemChip';
import {FULL_ROUTE, startOf, useCampaignPosition} from './campaignPosition';
import {useCharacterLevel} from './campaignLevel';
import {subscribe, type Run, type Step} from './native';
import {HintText, useCampaignTagger} from './hintText';
import './gemHud.css';

function Chain({a, level}: {a: GemAction; level?: number | null}) {
 const {needs} = actionReadiness(a, level);
 return <div className="gem-chain">
  <small>{a.source}{needs ? ' · needs level ' + needs : ''}</small>
  <div>
   {a.remove ? <>Remove <Gem name={a.gem}/>{a.target && <>from <Gem name={a.target}/></>}</>
    : a.from ? <>Move <Gem name={a.gem}/> from <Gem name={a.from}/>{a.target && <><i>→</i><Gem name={a.target}/></>}</>
    : <>{a.replace && <>Replace <Gem name={a.replace}/> with</>}
     <span className="gem-chip"><img width="22" height="22" alt="" src={'/icons/uncut-' + (a.kind ?? 'Skill') + '.png'}/>{a.kind ?? 'Skill'}{a.level && ' ' + a.level}</span>
     <i>→</i><Gem name={a.gem}/>{a.target && <><i>→</i><Gem name={a.target}/></>}</>}
  </div>
 </div>;
}

/**
 * The gem progress the HUD shows, at the shared campaign position (running timer, else Client.txt).
 * The active build's gem plan drives it; built-in starters carry theirs as a build too.
 */
function useGemProgress(run?:Run,zone?:string,at?:StepAt){
 const build=useShownBuild();
 const {player:level}=useCharacterLevel();
 const plan=build?.gemPlan;
 const own=run?.steps.length?run.steps:FULL_ROUTE;
 const tracked=useCampaignPosition({steps:own,run,observed:zone,level});
 // A caller that already knows the step (the shared campaign brief) passes it, so every surface shows one step.
 const steps=at?.steps??own;
 const start=at ? startOf(at.steps) : tracked.start;
 const index=at?.index??tracked.position?.stepIndex??0;
 const position=at ? (tracked.position ? {...tracked.position,stepIndex:index} : null) : tracked.position;
 return {progress:gemProgress(steps,index,plan,start,FULL_ROUTE,level),build,position,steps,start,level};
}
/** A known step: the route and the index into it. */
export type StepAt={steps:readonly Step[];index:number};

export function SkillPlan({run, zone}: {run?: Run; zone?: string}) {
 const {progress, build, position, steps, start, level} = useGemProgress(run, zone);
 const routeKey = JSON.stringify([build?.id, run?.build, steps.map(step => [step.name, step.zone])]);
 const [preview, setPreview] = useState<{routeKey: string; step: number} | null>(null);
 useEffect(() => {setPreview(null);}, [routeKey]);
 useEffect(() => {
  let live = true;
  let stop: (() => void) | undefined;
  void subscribe('campaign-run-reset', () => setPreview(null))
   .then(off => {if (live) stop = off; else off();}, () => {});
  return () => {live = false; stop?.();};
 }, []);

 const acts = tagStepActs(steps);
 const milestones = steps.flatMap((_, i) => i === 0 || acts[i] !== acts[i - 1] || progress.actions.has(i) ? [i] : []);
 const autoStep = position?.stepIndex ?? 0;
 const previewStep = preview?.routeKey === routeKey && milestones.includes(preview.step) ? preview.step : null;
 const shownStep = previewStep ?? autoStep;
 const stage = milestones.reduce((last, step, i) => step <= shownStep ? i : last, 0);
 const act = acts[shownStep];
 const here = previewStep === null ? position?.here : stepHere(steps, start)[previewStep];
 const positionLabel = previewStep !== null ? 'Preview'
  : position?.source === 'run' ? 'Auto · Timer'
  : position?.source === 'client' ? 'Auto · Client.txt'
  : position?.offRoute ? 'Auto · Off route' : 'Auto · Last known step';
 const links = previewStep === null ? progress.links : linksAt(progress.actions, previewStep);
 const changes = (progress.actions.get(milestones[stage]) ?? []).filter(a => a.remove || a.from || a.replace);
 const buildSkills = !links.size && !build?.gemPlan?.points.length ? buildLinksFor(build, act) : null;
 const label = build?.gemPlan ? 'Build plan' : buildSkills ? 'Build loadout' : 'Route plan';
 const select = (i: number) => setPreview({routeKey, step: milestones[i]});

 return <div className="skill-board">
  <section className="skill-progress" aria-label="Gem progression">
   <div className="hudtop">
    <b>{positionLabel}</b>
    <span>{[act?.startsWith('act') && 'Act ' + act.slice(3), here].filter(Boolean).join(' · ')}</span>
    {previewStep !== null && <button type="button" onClick={() => setPreview(null)}>Follow campaign</button>}
   </div>
   {milestones.length > 0 && <div className="skill-progress-controls">
    <button type="button" disabled={stage === 0} onClick={() => select(stage - 1)} aria-label="Previous gem stage">‹</button>
    <input type="range" min={0} max={milestones.length - 1} value={stage} disabled={milestones.length === 1}
     aria-label="Gem progression stage" aria-valuetext={(stage + 1) + ' of ' + milestones.length + (here ? ' · ' + here : '')}
     onChange={event => select(event.currentTarget.valueAsNumber)}/>
    <button type="button" disabled={stage + 1 >= milestones.length} onClick={() => select(stage + 1)} aria-label="Next gem stage">›</button>
    <small>{stage + 1} / {milestones.length}</small>
   </div>}
  </section>
  <div className="current-links">
   <div className="hudtop"><b>{previewStep === null ? 'CURRENT LINKS' : 'STAGE LINKS'}</b><span>{label}</span></div>
   {links.size ? <div className="drop-links">{Array.from(links,([skill,supports])=><div className="gem-link" key={skill}><Gem name={skill}/>{Array.from(supports,s=><Gem key={s} name={s}/>)}</div>)}</div>
    : buildSkills ? <BuildLinks skills={buildSkills}/>
    : <small>{progress.actions.size ? 'No planned links at this stage.' : 'Pick a build on the Builds tab, or apply PoB2 gems to your route.'}</small>}
   {changes.length > 0 && <div className="skill-link-changes">
    <b>LINK CHANGES</b>
    {changes.map((a, i) => <Chain key={i} a={a} level={previewStep === null ? level : undefined}/>)}
   </div>}
  </div>
  {progress.active && act && (!run?.finished || previewStep !== null) && <RandomGemPlan key={(build?.id ?? run?.build ?? '')+':'+act} build={build?.id ?? run?.build ?? ''} starter="" plan={progress.drops} act={act}/>}
 </div>;
}

/**
 * The step hint as the Campaign page draws it: instruction, gem actions, starter tip, the build's line for the step.
 * Overlays that show some of it elsewhere switch parts off (the info bar has its own gem row; the mini guide its own lines).
 */
export function HudStepHint({hint,run,zone,at,instruction:showInstruction=true,gems=true}: {hint?: string;run?:Run;zone?:string;at?:StepAt;instruction?:boolean;gems?:boolean}) {
 const guide=useGuideState();
 const starterOn=starterPicked(guide);
 const {progress:{now},position,steps}=useGemProgress(run,zone,at);
 // Same rendering as the info bars and the Campaign page: bosses, NPCs, items and gems as chips.
 const tag=useCampaignTagger();
 // A running timer owns the step; otherwise follow the shared campaign position (Client.txt / saved cursor),
 // so the HUD tracks town visits the same way as the info bars and the mini guide.
 const text=at ? steps[at.index]?.hint : run?.running ? hint : (steps[position?.stepIndex??-1]?.hint ?? hint);
 if (!text) return null;
 const {instruction,starter,build}=splitCampaignHint(text);
 const pob=!!steps[position?.stepIndex??-1]?.pobActions?.length;
 const chains=gems ? now : [];
 return <>{showInstruction && instruction && <div className="muted"><HintText text={tag(instruction)} campaign/></div>}{chains.map((a,i)=><Chain key={i} a={a} level={position?.level}/>)}{starterOn && starter && !now.length &&<div className="hud-build"><HintText text={tag(starter)} campaign/></div>}{build && !pob && <div className="hud-build"><HintText text={tag(build)} campaign/></div>}</>
}
