import {classifyStepKind, type CampaignStep} from '../shared/campaignTracker';

// Map chest art: https://cdn.poe2db.tw/image/Art/2DArt/UIImages/InGame/WorldMap/WorldMapContentChest.webp
export function CampaignArt({name, size = 16}: {name: string; size?: number}) {
  return <img className="step-kind-icon campaign-page-icon" alt="" width={size} height={size}
    src={'/icons/guide/' + name + (name === 'campaign-chest' ? '.webp' : '.png')}/>;
}

const art = {town: 'town', boss: 'arena', waypoint: 'waypoint', trial: 'lab', quest: 'quest', zone: 'in-out2'};

export function CampaignStepArt({step, size}: {step: CampaignStep; size?: number}) {
  const kind = classifyStepKind(step);
  const title = step.name.replace(/^\(Optional\)\s*/i, '');
  const name = /^(?:TP|Portal)\b/i.test(title) ? 'portal'
    : /\[\[boss:|^Kill\b/i.test(title) ? 'arena'
    : /^(?:Loot|Open)\b.*\b(?:chest|box|cache|stash)\b/i.test(title) ? 'campaign-chest'
    : /^(?:Speak|Talk|Turn in|Collect|Find|Open|Check)\b/i.test(title) && kind === 'zone' ? 'quest'
    : art[kind];
  return <CampaignArt name={name} size={size}/>;
}
