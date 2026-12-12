import type {CampaignReward} from '../shared/campaignGuide';
import type {LateActProgress} from '../shared/campaignLateProgress';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {CampaignArt, CampaignStepArt} from './campaignPageArt';
import {RewardChips, type GuideMode} from './campaignRewardHint';
import {HintText} from './hintText';

export function lateActRewards({guide}: LateActProgress): CampaignReward[] {
  return guide.zones.flatMap(zone => (zone.rewards ?? []).map((r): CampaignReward => ({
    zone: zone.zone,
    kind: r.scope === 'league' ? 'league' : r.kind === 'other' ? (/Skill Gem/.test(r.text) ? 'gem' : 'item')
      : r.kind === 'skill' ? 'passive' : r.kind === 'charm' ? 'item' : r.kind,
    pick: r.permanent ? 'core' : 'skip', reward: r.text, task: r.quest ?? r.text, source: r.source,
  })));
}

export function LateCampaignGuide({progress, mode, toggled, onToggle, formatTime}: {
  progress: LateActProgress;
  mode: GuideMode;
  toggled: ReadonlySet<string>;
  onToggle: (key: string) => void;
  formatTime: (ms: number) => string;
}) {
  const actRewards = lateActRewards(progress);
  return <div className="pace-table campaign-zone-guide" role="table" aria-label="Zone objectives and rewards">
    <div className="pace-row pace-row-head" role="row">
      <span role="columnheader">Step</span>
      <span role="columnheader">Time in zone</span>
      <span role="columnheader">Progress</span>
    </div>
    {progress.rows.map(({zone, current, visited, durationMs}) => {
      const key = progress.guide.id + ':guide:' + zone.zone;
      const open = (current || !visited) !== toggled.has(key);
      const state = current ? 'current' : visited ? 'done' : 'todo';
      const zoneRewards = actRewards.filter(item => zoneMatches(zone.zone, item.zone));
      const zoneName = zone.zone.split('|')[0].trim();
      const objectives = zone.steps;
      return <div key={key} role="rowgroup">
        <div className="pace-group loc-head" role="row" data-state={state}>
          <div role="cell">
            <button type="button" className="loc-toggle" aria-expanded={open} onClick={() => onToggle(key)}>
              <CampaignArt name={zone.town ? 'town' : zone.waypoint ? 'waypoint' : 'in-out2'}/>
              <b>{zoneName}</b>{zone.areaLevel && !zone.town && <small>Lv {zone.areaLevel}</small>}
              <small>{current ? 'Here now' : visited ? 'Visited' : 'Upcoming'}</small>
              {durationMs !== null && <small className="mono">{formatTime(durationMs)}</small>}
              <span aria-hidden="true">{open ? '▾' : '▸'}</span>
            </button>
          </div>
        </div>
        {open && objectives.map((step, index) => {
          const optional = /^\(Optional\)/i.test(step);
          const text = step.replace(/^\(Optional\)\s*/i, '');
          const title = mode === 'off' || zoneRewards.length ? text.replace(/\s*\{[^{}]+\}/g, '').trim() : text;
          return <div key={index + step} role="row" className="pace-row" data-status={current ? 'current' : 'upcoming'}>
            <div role="cell" className="pace-step">
              <span className="pace-index">{index + 1}</span>
              <CampaignStepArt step={{name: step, zone: '', hint: ''}}/>
              <div className="pace-name">
                <strong>{optional && <small className="campaign-optional">Optional · </small>}<HintText text={title} campaign/></strong>
                {index === objectives.length - 1 && <RewardChips items={zoneRewards} mode={mode} pageArt detailed/>}
              </div>
            </div>
            <span role="cell" className="pace-time">{index === 0 && durationMs !== null && <span className="mono" data-live={current}>{formatTime(durationMs)}</span>}</span>
            <span role="cell" className="pace-time">{index === 0 && <small>{current ? 'Here now' : visited ? 'Visited' : '—'}</small>}</span>
          </div>;
        })}
      </div>;
    })}
  </div>;
}
