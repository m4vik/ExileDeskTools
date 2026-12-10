import {useEffect,useMemo,useState} from 'react';
import objectives from '../shared/campaignObjectives.json';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {broadcast,read,subscribe,write} from './native';
import {HintText} from './hintText';
import './campaignGuide.css';

type Entry = typeof objectives[number];
const keyOf=(entry:Entry)=>'campaign-objective:'+entry.id;
/** Ticking an objective in one window (Campaign page, mini guide, info bar) updates the others. */
const CHANGED='campaign-objectives-changed';

/** The campaign objectives of a zone, in route order. */
export function objectivesAt(zone:string):Entry[] {
  return zone ? objectives.filter(entry=>zoneMatches(zone,entry.zone)) : [];
}

/** Done flags for a list of objectives, kept in step across windows. */
export function useObjectiveState(rows:Entry[]) {
  const [done,setDone]=useState<Record<string,boolean>>({});
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const ids=rows.map(entry=>entry.id).join('|');
  useEffect(()=>{
    let live=true;
    const load=()=>void Promise.all(rows.map(entry=>read(keyOf(entry),false).then(value=>[entry.id,!!value] as const)))
      .then(pairs=>{if(live){setDone(Object.fromEntries(pairs));setReady(true);}})
      .catch(e=>{if(live)setError(String(e));});
    load();
    const stop=subscribe(CHANGED,load);
    return ()=>{live=false;void stop.then(off=>off()).catch(()=>undefined);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[ids]);
  async function toggle(entry:Entry,checked:boolean) {
    setDone(current=>({...current,[entry.id]:checked}));
    try {await write(keyOf(entry),checked);await broadcast(CHANGED);}
    catch(e){setError(String(e));setDone(current=>({...current,[entry.id]:!checked}));}
  }
  return {done,ready,error,toggle};
}

function Objective({entry,done,ready,compact,onToggle}:{entry:Entry;done:boolean;ready:boolean;compact?:boolean;onToggle:(checked:boolean)=>void}) {
  return <li data-done={done||undefined} title={compact ? [entry.reward,entry.hint].filter(Boolean).join(' · ') || undefined : undefined}>
    <label><input type="checkbox" checked={done} disabled={!ready} onChange={event=>onToggle(event.target.checked)}/>
      {!compact && entry.legacyLeague && <small>{entry.legacyLeague} · 1.0 placement unconfirmed</small>}{entry.description}</label>
    {entry.reward && !(compact && done) && <strong>{entry.reward}</strong>}{!compact && entry.hint && <small>{entry.hint}</small>}
  </li>;
}

/**
 * The zone's objectives. The Campaign page folds them under a summary; the overlays (`inline`) list them open,
 * and `compact` (mini guide, info bar) drops hints and sorts finished ones last, crossed out. Same data and tick state everywhere.
 */
export function ZoneObjectives({zone,inline=false,compact=false,limit}:{zone:string;inline?:boolean;compact?:boolean;limit?:number}) {
  const [open,setOpen]=useState(false);
  const rows=useMemo(()=>objectivesAt(zone),[zone]);
  const {done,ready,error,toggle}=useObjectiveState(rows);
  if(!rows.length)return null;
  const left=rows.filter(entry=>!done[entry.id]).length;
  // Overlays: open objectives first (`limit` caps only these), then every finished one, crossed out, so a wrong
  // tick can be undone in place. The Campaign page keeps route order.
  const open_=compact ? rows.filter(entry=>!done[entry.id]) : rows;
  const openShown=limit ? open_.slice(0,limit) : open_;
  const finished=compact ? rows.filter(entry=>done[entry.id]) : [];
  const cut=[...openShown,...finished];
  const item=(entry:Entry)=><Objective key={entry.id} entry={entry} done={!!done[entry.id]} ready={ready} compact={compact} onToggle={checked=>void toggle(entry,checked)}/>;
  const list=<ul className="zone-objectives" data-compact={compact||undefined}>
    {openShown.map(item)}
    {open_.length>openShown.length && <li className="zone-objectives-more">+{open_.length-openShown.length} more</li>}
    {finished.map(item)}
  </ul>;
  if(inline)return <div className="zone-objectives-inline">
    <small className="zone-objectives-head">Zone objectives · {left ? left+' left' : 'all done'}</small>
    {cut.length>0 && list}
    {error && <small role="alert">{error}</small>}
  </div>;
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Zone objectives · {left<rows.length ? `${left} of ${rows.length} left` : rows.length}</summary>
    <small>MultiTool · Wex · campaign-route-poe2 v2.0</small>
    {open && list}
    {error && <small role="alert">{error}</small>}</details>;
}

/** The zone's objectives the player still has to do (ticked on the Campaign page = done), in route order. */
const plain=(text:string)=>text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

/**
 * The zone's objectives the player still has to do (ticked on the Campaign page = done), in route order.
 * `except` drops an objective the overlay already shows as its step line ("Enter The Titan Grotto").
 */
export function useOpenObjectives(zone:string,except?:string) {
  const rows=useMemo(()=>objectivesAt(zone),[zone]);
  const {done}=useObjectiveState(rows);
  const skip=except ? plain(except) : '';
  const open=rows.filter(entry=>!done[entry.id] && !(skip && plain(entry.description)===skip));
  return {open,total:rows.length};
}

/** The zone's open objectives as plain guide lines (mini guide): mandatory first, at most `limit`, then "+N more". */
export function ZoneObjectiveLines({zone,tag,limit=4,except}:{zone:string;tag:(text:string)=>string;limit?:number;except?:string}) {
  const {open,total}=useOpenObjectives(zone,except);
  if(!open.length)return total ? <small className="zone-objectives-head">Zone objectives · all done</small> : null;
  const sorted=[...open.filter(entry=>!/^Optional:/i.test(entry.description)),...open.filter(entry=>/^Optional:/i.test(entry.description))];
  const shown=sorted.slice(0,limit);
  return <ul className="objective-lines">
    {shown.map(entry=><li key={entry.id}><ObjectiveLine entry={entry} tag={tag}/></li>)}
    {sorted.length>shown.length && <li className="fit-more">+{sorted.length-shown.length} more</li>}
  </ul>;
}

/**
 * One objective as a guide line for the overlays: an icon, the task (bosses, items and gems drawn as chips) and
 * its reward in green. No checkbox: the overlays are read at a glance, ticking stays on the Campaign page.
 */
export function ObjectiveLine({entry,tag}:{entry:Entry;tag:(text:string)=>string}) {
  const optional=/^Optional:\s*/i.test(entry.description);
  const text=entry.description.replace(/^Optional:\s*/i,'');
  return <span className="objective-line" data-optional={optional||undefined} title={[entry.description,entry.reward,entry.hint].filter(Boolean).join(' · ')}>
    <span className="objective-mark" aria-hidden="true">{optional?'◇':'◆'}</span>
    <span className="objective-text"><HintText text={tag(text)} campaign/>{optional && <em>optional</em>}{entry.reward && <strong><HintText text={tag(entry.reward)} campaign/></strong>}</span>
  </span>;
}
