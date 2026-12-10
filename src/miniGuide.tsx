import React,{useEffect,useMemo,useState} from 'react';
import {tagStepActs, type ActId} from '../shared/campaignTracker';
import zones from '../shared/campaignZones.json' with {type:'json'};
import {subscribe, type Step} from './native';
import './miniGuide.css';
import {stepHere} from '../shared/guide/position';
import {CampaignStepBrief, CampaignStepLine, campaignArea, useCampaignNow} from './campaignNow';
import {HintText, useCampaignTagger} from './hintText';
import {ZoneObjectiveLines} from './zoneObjectives';
import {useGuideData, useGuideState} from './guideStore';
import {locateVisit} from '../shared/guide/resolve';
import {HintTooltipLayer} from './hintText';
import {GuideStepList, VisualCue, splitSteps} from './guideSteps';
import {linkGemRewards} from '../shared/guide/gemRewardLinks';
import {BuildZoneLines} from './buildNow';

const names:Record<ActId,string>={act1:'Act I',act2:'Act II',act3:'Act III',act4:'Act IV',interlude:'Interludes',act5:'Act V',act6:'Act VI',custom:'Route'};
function area(raw:string){const first=raw.split('|')[0].trim();return zones[first as keyof typeof zones]??first}

export function MiniGuide({steps,defaults,index,observed,finished,logStatus,onSplit}:{steps:Step[];defaults:Step[];index:number;observed:string;finished:boolean;logStatus?:string;onSplit?:()=>void}){
 const route=steps.length?steps:defaults;
 const tags=tagStepActs(route);
 const [browse,setBrowse]=useState<number|null>(null);
 // Same rendering as the info bars and the Campaign page: bosses, NPCs, items and gems as chips.
 const tag=useCampaignTagger();
 const guideData=useGuideData(), guideState=useGuideState();
 const zone=logStatus?'':observed;
 // One campaign position for every window: a running timer is authoritative (its auto-splits use the same
 // Client.txt); otherwise the Client.txt zone near the shared saved cursor.
 const running=!!onSplit;
 // The same position, area and guide blocks as the Campaign page and the info bars (campaignNow.tsx).
 const now=useCampaignNow({steps:route,run:running?{index,running:true,finished}:null,observed:zone});
 const {position,start,setCursor}=now;
 const sources=useMemo(()=>stepHere(route,start||'Campaign start'),[route,start]);
 const found=position && (position.source==='client'||position.source==='run') && !position.offRoute ? position.stepIndex : null;
 const live=position?.stepIndex??0;
 // A run reset (any window) also drops a browse preview; the shared cursor is reset by the position hook.
 useEffect(()=>{
   let live=true, stop:(()=>void)|undefined;
   void subscribe('campaign-run-reset',()=>setBrowse(null)).then(off=>{if(live)stop=off;else off()},()=>{});
   return ()=>{live=false;stop?.()};
 },[]);
 // Browsing is only a temporary preview, not a persistent pause in tracking.
 useEffect(()=>{setBrowse(null)},[observed,index]);
 const i=Math.max(0,Math.min(browse??live,route.length-1)), step=route[i];
 if(!step)return <p>No campaign route selected.</p>;
 const act=tags[i], groups=Array.from(new Set(tags)), group=groups.indexOf(act);
 // Live: where the player is (Client.txt, else the route's zone for the step); browsing: the browsed step's zone.
 const area_=browse===null ? campaignArea(null,zone,sources[i]) : sources[i];
 const here=area(area_) || step.name;
 const matched=defaults.find(s=>s.name===step.name && s.zone===step.zone);
 const brief=step.mini || matched?.mini;
 const target=area(step.zone);
 const end=finished && browse===null && !zone;
 // Client.txt says the player is in a zone the route does not visit (hideout, side town): the saved step is
 // somewhere else, so the guide shows this zone's own objectives and rewards, as the info bar does.
 const offTrack=browse===null && !!zone && found===null && !end;
 // The short lines of the step; its destination is on the step line above them (icon, name, → zone).
 // The zone's guide entry (genericRoute.json), for the visit this step is on, as the info bar picks it.
 const entry=end||offTrack?null:locateVisit(guideData?.route,area_,{next:step.zone,history:sources.slice(0,i)})?.zone??null;
 const todo=entry?.steps?.length?splitSteps(entry.steps).todo:null;
 const rows=brief?brief.split(' • '):[];
 const prev=()=>setBrowse(tags.indexOf(groups[group-1]));
 const next=()=>setBrowse(tags.indexOf(groups[group+1]));
 // Pinning a step by hand moves the cursor too, so tracking resumes from there.
 const pin=()=>{if(browse===null)return;setCursor(browse);setBrowse(null)};
 return <section aria-label="Campaign field guide">
 <header><div className="mini-kicker"><span className="mini-dot"/>{browse!==null?'BROWSING':found!==null?'LIVE · CLIENT.TXT':'ROUTE GUIDE'}</div><div className="mini-nav"><button disabled={group<1} onClick={prev} aria-label="Previous act">‹</button><b>{names[act]}</b><button disabled={group>=groups.length-1} onClick={next} aria-label="Next act">›</button></div></header>
 <h2>{end?'Route finished':here}</h2>
 {!end && browse===null && zone && found===null && <small className="mini-location">Off route: {area(observed)}</small>}
 {browse===null && logStatus && <small className="mini-location">{logStatus}</small>}
 {offTrack && <div className="mini-body"><p className="mini-note">Not on the route: notes for this zone only.</p><ZoneObjectiveLines zone={area_} tag={tag} limit={4}/></div>}
 {!end && !offTrack && todo && <div className="mini-body"><HintTooltipLayer entities={guideData?.entities??{}} modifier={guideState.settings.previewModifier}><GuideStepList steps={todo} cuts={entry && guideState.settings.showBuildLayer ? linkGemRewards(entry.zone, todo, guideState.active?.gemPlan) : undefined}/>{entry?.cues?.[0] && <VisualCue cue={entry.cues[0]}/>}</HintTooltipLayer><BuildZoneLines steps={route} index={i} start={start}/></div>}
 {!end && !offTrack && !todo && <div className="mini-body"><CampaignStepLine step={step} size={14}/>
 <CampaignStepBrief steps={route} index={i} start={start} here={end?'':area_} variant="mini">
 {rows.length>0 && <ul className="mini-rows">{rows.map((row,k)=>{const [task,reward]=row.split(' → '),optional=task.startsWith('Optional: ');return <li key={k}><span><HintText text={tag(task.replace(/^Optional: /,''))} campaign/>{optional && <em>optional</em>}</span>{reward && <strong><HintText text={tag(reward)} campaign/></strong>}</li>})}</ul>}
 </CampaignStepBrief></div>}
 {end && <ul className="mini-rows"><li><span>Campaign complete</span></li></ul>}
 <footer><span>{i+1} / {route.length}</span><button aria-label="Previous step" disabled={!i} onClick={()=>setBrowse(i-1)}>←</button><button aria-label="Next step" disabled={i===route.length-1} onClick={()=>setBrowse(i+1)}>→</button>{browse!==null?<>{!onSplit&&<button className="mini-follow" onClick={pin} title="Continue tracking from this step">I am here</button>}<button className="mini-follow" onClick={()=>setBrowse(null)}>↩ Follow route</button></>:onSplit&&i===index&&!target&&!end?<button className="mini-follow" onClick={onSplit}>Mark split ✓</button>:null}</footer>
 </section>
}
