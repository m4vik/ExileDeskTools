// The zone guide as the overlays draw it (info bar, mini guide), domistae / CobraWeed style: one readable
// line per step from genericRoute.json `steps`, a game icon in front (Exile UI's leveling-tracker set, MIT,
// public/icons/guide), bosses in red, NPCs in gold, places in blue, rewards as tags with gem or currency art.
// "Tip:" / "Warning:" lines and the zone's visual cues go to their own column. No second data format: the
// same `steps` feed the Campaign page, MCP and build packs.
import React from 'react';
import {parseHintText} from '../shared/guide/tokens';
import type {FitItem} from './fitList';
import type {BuildGemAction} from '../shared/guide/schema';
import {GemArt} from './gemChip';
import './guideSteps.css';

/** Per step, per reward tag: the build gem cut from that reward (shared/guide/gemRewardLinks.ts). */
export type GemCuts = readonly (readonly (BuildGemAction | undefined)[])[];

const ICON = (name: string) => '/icons/guide/' + name + '.png';

/** A tip or warning rather than a step to do. */
export const isTip = (step: string) => /^(?:\(Optional\)\s*)?(?:Tip|Warning):/i.test(step) || /\bWarning:/.test(step);
export const isOptional = (step: string) => /^\((?:Optional|Opt)\)/i.test(step);

/** Steps to do, and the tips, in route order. */
export function splitSteps(steps: readonly string[]) {
  return {todo: steps.filter(step => !isTip(step)), tips: steps.filter(isTip)};
}

/** The game icon a step leads with: what the player does there. */
function stepIcon(step: string): string | null {
  const raw = step.replace(/^\((?:Optional|Opt|1st char)\)\s*/i, '');
  // The words the player reads, not the markup: "Take [[obj:waypoint|waypoint]]" reads "Take waypoint".
  const plain = raw.replace(/\[\[[a-z]+:([^\]|]+)\|?([^\]]*)\]\]/g, (_m, slug: string, name: string) => name || slug.replace(/-/g, ' '));
  if (/\[\[boss:/.test(raw) || /^Kill\b/i.test(plain)) return 'arena';
  if (/^(?:TP|Portal)\b/i.test(plain)) return 'portal';
  if (/^(?:Waypoint\b|Take (?:the )?(?:WP|waypoint)\b)/i.test(plain)) return 'waypoint';
  if (/\b(?:trial|ascendancy)\b/i.test(plain)) return 'lab';
  if (/^(?:Talk|Speak|Hand|Give|Summon|Find\/summon)\b/i.test(plain) || /^\[\[npc:/.test(raw)) return 'quest';
  if (/^(?:Enter|Travel|Exit|Go|Back|Downstairs|Upstairs|Stairs)\b/i.test(plain) || /\bsail to\b/i.test(plain)) return 'in-out2';
  if (/\bcheckpoint\b/i.test(plain)) return 'checkpoint';
  if (/^(?:Sell|Buy)\b/i.test(plain)) return 'town';
  if (/\[\[(?:item|obj):/.test(raw) || /^(?:Loot|Open|Find|Activate|Use|Interact)\b/i.test(plain)) return 'quest_2';
  return null;
}

/** Currency and gem art for reward tags, by the words they use. */
const REWARD_ART: [RegExp, string][] = [
  [/\bskill gem\b/i, 'skill'], [/\bsupport gem\b/i, 'support'], [/\bspirit gem\b/i, 'spirit'],
  [/book of specialisation|mysterious vial/i, 'quest'], [/conquerors supplies/i, 'quest_2'], [/artificer/i, 'artificer'], [/jeweller/i, 'jeweller'], [/regal/i, 'regal'], [/augment/i, 'aug'], [/transmut/i, 'trans'],
  [/alchemy/i, 'alch'], [/exalt/i, 'exa'], [/gemcutter/i, 'gcp'], [/\bring\b/i, 'ring'], [/\brune\b/i, 'rune'], [/flask/i, 'flasks'],
];
/** Rewards that stay with the character: drawn solid, like domistae's "Permanent" tag. */
const PERMANENT = /\b(?:res(?:ist(?:ance)?)?|skill points?|spirit\b(?! gem)|maximum life|life\b|ascendancy|charm slot|permanent|passive)/i;

const COMPASS: Record<string, number> = {north: 0, 'north-east': 1, northeast: 1, east: 2, 'south-east': 3, southeast: 3, south: 4, 'south-west': 5, southwest: 5, west: 6, 'north-west': 7, northwest: 7};

/** Plain text with compass words given their arrow ("(north)" → ↑ north). */
function withCompass(text: string, key: string): React.ReactNode[] {
  return text.split(/\b(north-east|north-west|south-east|south-west|northeast|northwest|southeast|southwest|north|south|east|west)\b/i).map((part, i) => {
    const dir = i % 2 ? COMPASS[part.toLowerCase()] : undefined;
    return dir === undefined ? <React.Fragment key={key + i}>{part}</React.Fragment>
      : <span key={key + i} className="gs-dir"><img alt="" src={ICON(String(dir))}/>{part}</span>;
  });
}

/** Markup → coloured names (boss, npc, area, item) that still open the entity card on hover. */
function Rich({text, k}: {text: string; k: string}) {
  return <>{parseHintText(text).map((segment, i) => segment.type === 'text'
    ? <React.Fragment key={k + i}>{withCompass(segment.text, k + i + ':')}</React.Fragment>
    : <span key={k + i} className={'gs-ent gs-' + segment.kind} data-entity={segment.id}>{segment.text}</span>)}</>;
}

function RewardTag({text, k}: {text: string; k: string}) {
  const plain = text.replace(/\[\[[a-z]+:[^\]|]+\|?([^\]]*)\]\]/g, '$1');
  const currency = /chaos orb/i.test(plain) ? '/icons/chaos.png' : /vaal orb/i.test(plain) ? '/icons/vaal.png' : /greater jeweller/i.test(plain) ? '/icons/greater-jeweller.png' : undefined;
  const art = REWARD_ART.find(([re]) => re.test(plain))?.[1];
  const kind = /\bgem\b/i.test(plain) ? 'gem' : PERMANENT.test(plain) ? 'perm' : 'loot';
  return <span className="gs-reward" data-kind={kind}>{(currency || art) && <img alt="" src={currency ?? ICON(art!)}/>}<Rich text={text} k={k}/></span>;
}

/** What the build cuts this uncut gem into: an arrow, the gem's picture and name, where it goes. */
function GemCut({action}: {action: BuildGemAction}) {
  const where = action.target ? 'socket in ' + action.target : action.replace ? 'replaces ' + action.replace : '';
  return <span className="gs-cut" title={['Your build: cut into ' + action.gem, where, action.source].filter(Boolean).join(' · ')}>
    <i aria-hidden="true">→</i><GemArt name={action.gem} size={16} kind={action.kind}/><b>{action.gem}</b>
    {action.target && <small>in {action.target}</small>}
  </span>;
}

/** A line's text: rewards in braces become tags (a gem reward followed by the build's gem), the rest is rich text. */
function LineText({text, cuts}: {text: string; cuts?: readonly (BuildGemAction | undefined)[]}) {
  const parts = text.split(/(\{[^{}]*\})/);
  let tag = -1;
  return <>{parts.map((part, i) => {
    if (!(part.startsWith('{') && part.endsWith('}'))) return <Rich key={i} text={part} k={'t' + i}/>;
    const cut = cuts?.[++tag];
    return <React.Fragment key={i}><RewardTag text={part.slice(1, -1)} k={'r' + i}/>{cut && <GemCut action={cut}/>}</React.Fragment>;
  })}</>;
}

/** One step to do; `cuts` (one per reward tag) adds what the build makes from a gem reward. */
export function GuideStep({step, cuts}: {step: string; cuts?: readonly (BuildGemAction | undefined)[]}) {
  const optional = isOptional(step);
  const icon = /^\(Optional\) League mechanic\b/i.test(step) ? 'quest_2' : stepIcon(step);
  const text = step.replace(/^\((?:Optional|Opt)\)\s*/i, '');
  return <span className="gs" data-optional={optional || undefined}>
    <span className="gs-icon">{icon ? <img alt="" src={ICON(icon)}/> : <i className="gs-dot"/>}</span>
    <span className="gs-text">{optional && <em className="gs-opt">Opt</em>}<LineText text={text} cuts={cuts}/></span>
  </span>;
}

/** A tip or warning (second column). */
export function GuideTip({step}: {step: string}) {
  const warning = /\bWarning:/i.test(step);
  const text = step.replace(/^(?:\(Optional\)\s*)?(?:Tip|Warning):\s*/i, '').replace(/^.*?\bWarning:\s*/, '');
  return <span className="gs gs-tip" data-warning={warning || undefined} title={text.replace(/\[\[[a-z]+:[^\]|]+\|?([^\]]*)\]\]/g, '$1')}>
    <span className="gs-icon"><i className="gs-tip-mark">{warning ? '!' : 'i'}</i></span>
    <span className="gs-text"><LineText text={text}/></span>
  </span>;
}

/** The zone's visual cue: the first sentence names it, bold; the rest is how to read the map. */
export function VisualCue({cue}: {cue: string}) {
  const [, head = '', rest = cue] = /^([^.]{2,60}\.)\s*(.*)$/s.exec(cue) ?? [];
  return <span className="gs-cue" title={cue}>
    <small>Visual cue</small>
    <span className="gs-text">{head && <b>{head} </b>}<Rich text={rest} k="cue"/></span>
  </span>;
}

/** Steps as FitList items, route order; optional ones give way first when the bar is short. */
export function stepItems(steps: readonly string[], prefix = 's', cuts?: GemCuts): FitItem[] {
  return steps.map((step, i) => ({key: prefix + i + step, className: 'gs-row', drop: isOptional(step) ? 1 : 0, node: <GuideStep step={step} cuts={cuts?.[i]}/>}));
}

/** Plain list (mini guide). */
export function GuideStepList({steps, cuts}: {steps: readonly string[]; cuts?: GemCuts}) {
  return <ul className="gs-list">{steps.map((step, i) => <li key={i + step} className="gs-row"><GuideStep step={step} cuts={cuts?.[i]}/></li>)}</ul>;
}
