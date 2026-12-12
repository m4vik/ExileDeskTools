import React, {useEffect, useMemo, useState} from 'react';
import levels from '../shared/campaignAreaLevels.json';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {ACT_META, isManualActTemplate, isTownZone, type ActId} from '../shared/campaignTracker';
import {rewardsAt, tricksAt} from '../shared/campaignGuide';
import {splitCampaignHint} from '../shared/campaignStarters';
import {analyzeMapMods, analyzeMapModLines, type KeyStat, type MapModReport, type OcrMapModReport} from '../shared/mapMods';
import {mapValueIndex} from '../shared/mapValue';
import {CampaignGemRow} from './gemChip';
import {FULL_ROUTE, useCampaignPosition} from './campaignPosition';
import {
  BAR_CURRENCIES, BAR_CURRENCY_LABEL, BAR_CURRENCY_SHORT, BAR_TARGETS, barChangePct, cleanBarPins, convertBarPrice, formatBarPrice,
  ratesFromItems, visibleBarItems, type BarCurrency, type BarItem, type BarRates,
} from '../shared/marketBar';
import {BAR_PINS_EVENT, BAR_PINS_KEY, ExchangeCalcPanel} from './exchangeCalc';
import {currencyName, currencyShortName, useCurrencyCatalog} from './currencyArt';
import {ItemIcon} from './ui/components';
import {PERMANENT_BONUSES} from '../shared/poe2Reference';
import {exileUiPoe2Hints} from '../shared/exileUiPoe2Hints';
import {
  actOfZone, experience, starterOfBuild, vendorChecks, vendorStatus,
  type CharacterStats,
} from '../shared/characterHelp';
import {
  ENDGAME_STAGES, activeEndgameStage, computeMapSessionStats, createMapSession, formatShortDuration,
  isEndgameZone, isHideoutZone, recordMapZone, resolveBandMode, stageProgress,
  type BandMode, type MapSession,
} from '../shared/endgameProgression';
import {matchesEntry, buildActNotes, buildVendorChecksFor, flattenRoute, locateVisit, locateZone, nextZone, zoneHints, type ZoneLocation} from '../shared/guide/resolve';
import {stepHere} from '../shared/guide/position';
import type {Hint} from '../shared/guide/schema';
import {campaignHintTagger} from '../shared/guide/campaignHintTags';
import {displayZone} from './actOneRoute';
import {resolveInitialLeague} from './leagueState';
import {GUIDE_KEYS, starterPicked, useGuideData, useGuideState, type ZonePin} from './guideStore';
import {HintText, HintTooltipLayer} from './hintText';
import {CampaignStepLine, campaignArea} from './campaignNow';
import {FitList, type FitItem} from './fitList';
import {GuideTip, VisualCue, splitSteps, stepItems} from './guideSteps';
import {linkGemRewards} from '../shared/guide/gemRewardLinks';
import {ObjectiveLine, useOpenObjectives} from './zoneObjectives';
import {RewardLine, useGuideMode} from './campaignRewardHint';
import {HudStepHint} from './hudStepHint';
import {UiIcon} from './ui/icons';
import {broadcast, call, clock, isTauri, read, subscribe, write, type Snapshot, type Step} from './native';
import './helperBands.css';

type Role = 'character' | 'leveling' | 'all';
type BandState = {role: Role | null; enabled: boolean; follow: boolean};
type FarmStrategySummary = {name: string; investment?: string; atlas?: string | null; video?: string | null};
type MarketBarItem = BarItem;
type MarketBarState = {league: string; source: string; received: number; stale?: boolean; items: MarketBarItem[]; rates?: BarRates; pinned?: MarketBarItem[]};
/** Browser preview with `demo=1`: one pinned slot, so the ticker layout can be checked without the market service. */
const DEMO_PINNED: MarketBarItem[] = [{id: 'Currency/CurrencyBreachShard', label: 'CurrencyBreachShard', name: 'CurrencyBreachShard', priceEx: 0.9, prevEx: 1}];
const BAR_CURRENCY_KEY = 'market-bar-currency';

const OFFLINE_MARKET_ITEMS: MarketBarItem[] = [
  {id: 'divine', label: 'Divine', name: 'Divine Orb', priceEx: 118.5},
  {id: 'chaos', label: 'Chaos', name: 'Chaos Orb', priceEx: 4.35},
  {id: 'exalted', label: 'Exalted', name: 'Exalted Orb', priceEx: 1},
  {id: 'annul', label: 'Annul', name: 'Orb of Annulment', priceEx: 34.8},
  {id: 'vaal', label: 'Vaal', name: 'Vaal Orb', priceEx: 2.8},
  {id: 'perfect-jeweller', label: 'Perf. Jeweller', name: "Perfect Jeweller's Orb", priceEx: 408},
];

const STATS_KEY = 'character-stats';
const VENDOR_KEY = 'vendor-checks-done';
const BONUS_KEY = 'campaign-permanent-bonuses';
const MODE_KEY = 'band-mode';
const ENDGAME_CHECKLIST_KEY = 'endgame-checklist';
const ENDGAME_STAGE_KEY = 'endgame-stage';
const MAP_SESSION_KEY = 'endgame-map-session';

/** PERMANENT_BONUSES label their act in English (older saves in Russian). */
const BONUS_ACT: Record<ActId, RegExp> = {act1: /^(?:Act|Акт) 1/, act2: /^(?:Act|Акт) 2/, act3: /^(?:Act|Акт) 3/, act4: /^(?:Act|Акт) 4/, interlude: /^(?:Interlude|Интерлюдия)/, act5: /^(?:Act|Акт) 5/, act6: /^(?:Act|Акт) 6/, custom: /^$/};

function previewModeParam(): BandMode | null {
  if (isTauri()) return null;
  const raw = new URLSearchParams(location.search).get('mode');
  return raw === 'endgame' || raw === 'campaign' || raw === 'uber' ? raw : null;
}

function useBandData() {
  const [snap, setSnap] = useState<Snapshot>();
  const [level, setLevel] = useState<number | null>(null);
  const [areaLevel, setAreaLevel] = useState<number | null>(null);
  const [who, setWho] = useState<{name: string; class: string} | null>(null);
  const [stats, setStats] = useState<CharacterStats>({});
  const [route, setRoute] = useState<Step[]>([]);
  const [vendorDone, setVendorDone] = useState<string[]>([]);
  const [bonuses, setBonuses] = useState<string[]>([]);
  const [mode, setModeState] = useState<BandMode>(() => previewModeParam() ?? 'campaign');
  const [endgameDone, setEndgameDone] = useState<string[]>([]);
  const [selectedStage, setSelectedStage] = useState<number | null>(null);
  const [session, setSession] = useState<MapSession>(() => createMapSession());
  const [pin, setPinState] = useState<ZonePin | null>(null);
  // When the last snapshot arrived, so the running timer can count on from it.
  const [snapAt, setSnapAt] = useState(() => performance.now());

  useEffect(() => {
    let live = true;
    const loadStatus = () => call<Snapshot>('status').then(s => {if (live) {setSnap(s); setSnapAt(performance.now());}}).catch(() => {});
    const loadLevel = () => Promise.all([
      read<number | null>('character-level', null), read<number | null>('area-level', null),
      read<{name: string; class: string} | null>('character-name', null),
    ]).then(([n, a, w]) => {if (!live) return; setLevel(n); setAreaLevel(a); setWho(w);}).catch(() => {});
    const loadSaved = () => Promise.all([
      read<CharacterStats>(STATS_KEY, {}), read<{steps: Step[]} | null>('route', null),
      read<string[]>(VENDOR_KEY, []), read<string[]>(BONUS_KEY, []),
      read<ZonePin | null>(GUIDE_KEYS.zonePin, null),
    ]).then(([s, r, v, b, p]) => {if (!live) return; setStats(s); setRoute(r?.steps ?? []); setVendorDone(v); setBonuses(b); setPinState(p);}).catch(() => {});
    const loadEndgame = () => Promise.all([
      read<BandMode | null>(MODE_KEY, null),
      read<string[]>(ENDGAME_CHECKLIST_KEY, []),
      read<number | null>(ENDGAME_STAGE_KEY, null),
      read<MapSession | null>(MAP_SESSION_KEY, null),
    ]).then(([m, checklist, stageNo, savedSession]) => {
      if (!live) return;
      const forced = previewModeParam();
      setModeState(forced ?? resolveBandMode(m));
      setEndgameDone(checklist);
      setSelectedStage(stageNo);
      if (savedSession && typeof savedSession.startedAt === 'number') setSession(savedSession);
    }).catch(() => {});

    const subs = [
      subscribe('changed', () => {void loadStatus(); void loadSaved();}),
      subscribe('character-level-changed', loadLevel),
      subscribe('character-stats-changed', loadSaved),
      subscribe('band-mode-changed', loadEndgame),
      subscribe('endgame-state-changed', loadEndgame),
    ];
    void Promise.all(subs).then(() => Promise.all([loadStatus(), loadLevel(), loadSaved(), loadEndgame()]));
    return () => {live = false; subs.forEach(s => void s.then(stop => stop()));};
  }, []);

  // Browser preview only: ?zone= stands in for Client.txt.
  const previewZone = isTauri() ? null : new URLSearchParams(location.search).get('zone');
  const observedZone = previewZone ?? snap?.zone ?? '';
  // A manual pick holds until Client.txt reports the next zone change.
  const zone = pin && pin.observed === observedZone ? pin.zone : observedZone;

  // Record zone transitions for endgame map session tracker (QOL-1).
  useEffect(() => {
    if ((mode !== 'endgame' && mode !== 'uber') || !observedZone) return;
    setSession(prev => {
      const next = recordMapZone(prev, observedZone, Date.now());
      if (next !== prev) {
        void write(MAP_SESSION_KEY, next).then(() => broadcast('endgame-state-changed')).catch(() => {});
      }
      return next;
    });
  }, [mode, observedZone]);

  async function setMode(next: BandMode) {
    setModeState(next);
    await write(MODE_KEY, next);
    await broadcast('band-mode-changed');
  }

  async function pinZone(next: string | null) {
    const value = next ? {zone: next, observed: observedZone} : null;
    setPinState(value);
    await write(GUIDE_KEYS.zonePin, value);
    await broadcast('character-stats-changed');
  }

  async function toggleEndgameChecklist(id: string) {
    const next = endgameDone.includes(id) ? endgameDone.filter(item => item !== id) : [...endgameDone, id];
    setEndgameDone(next);
    await write(ENDGAME_CHECKLIST_KEY, next);
    await broadcast('endgame-state-changed');
  }

  async function chooseStage(stageNo: number | null) {
    setSelectedStage(stageNo);
    await write(ENDGAME_STAGE_KEY, stageNo);
    await broadcast('endgame-state-changed');
  }

  async function resetSession() {
    const fresh = createMapSession(Date.now());
    const seeded = observedZone ? recordMapZone(fresh, observedZone, Date.now()) : fresh;
    setSession(seeded);
    await write(MAP_SESSION_KEY, seeded);
    await broadcast('endgame-state-changed');
  }

  const steps = snap?.run.steps.length ? snap.run.steps : route;
  return {
    snap, snapAt, zone, observedZone, pinned: zone !== observedZone, pinZone, level, areaLevel, who, stats, setStats, steps,
    vendorDone, setVendorDone, bonuses, setBonuses,
    mode, setMode, endgameDone, toggleEndgameChecklist, selectedStage, chooseStage,
    session, resetSession,
  };
}
type BandData = ReturnType<typeof useBandData>;

/**
 * Exile UI's PoE 2 guide: an entry's lines are done in the zone before it and lead to its zone.
 * Matched only when the entries are adjacent in the file, so skipped groups never shift the tips.
 * Without a known next zone, the lines of the first entry that starts in this zone are used.
 */
function guideLines(zone: string, act: ActId, nextZoneName?: string): string[] {
  if (!zone) return [];
  for (let i = 1; i < exileUiPoe2Hints.length; i++) {
    const before = exileUiPoe2Hints[i - 1], entry = exileUiPoe2Hints[i];
    if (!zoneMatches(before.zone, zone)) continue;
    if (nextZoneName ? zoneMatches(entry.zone, nextZoneName) && entry.act === act : true) return entry.lines;
  }
  return [];
}

/**
 * Everything the campaign strip shows, worked out once per render of the bar.
 *
 * The step comes from the shared campaign position (pinned zone, else the running timer, else Client.txt
 * near the saved cursor), the same one the tracker, mini guide and HUD use. Generic lines follow the zone
 * shown; the build layer (notes, gems, regexes, act) follows the position's step, so they move together.
 */
function useCampaignView(data: BandData) {
  const guide = useGuideData();
  const entities = guide?.entities;
  const tagHint = useMemo(() => campaignHintTagger(entities ?? {}), [entities]);
  const {snap, zone: observed, level} = data;
  const guideState = useGuideState();
  // Only a starter picked on the Builds tab brings its tips; the route's own hints show without them.
  const starterOn = starterPicked(guideState);
  const starter = starterOn && guideState.active ? starterOfBuild(guideState.active.id) : undefined;
  const run = snap?.run;
  const steps = data.steps.length ? data.steps : FULL_ROUTE;
  const {position, start} = useCampaignPosition({steps, run, observed: data.observedZone, pinned: data.pinned ? observed : null, level});
  // A pinned zone that is not on this route keeps its own act; otherwise the step decides.
  const onStep = !!position && (!data.pinned || position.source === 'pinned');
  const step = onStep ? steps[position!.stepIndex] : undefined;
  const stepNext = onStep ? steps[position!.stepIndex + 1] : undefined;
  const zone = isManualActTemplate(step) ? '' : observed;
  const observedAct = actOfZone(zone);
  const lateZone = observedAct === 'act5' || observedAct === 'act6';
  const act: ActId = lateZone ? observedAct : (onStep && position!.act) || observedAct;

  return useMemo(() => {
    const route = guide?.route ?? null;
    // Towns and hubs repeat on the route: the position's step (where the player goes next, where they came
    // from) picks the visit, so the caravan after the Bone Pits shows the Keth turn-in, not the first visit.
    const location: ZoneLocation | undefined = onStep
      ? locateVisit(route, zone, {next: step?.zone, history: stepHere(steps, start).slice(0, position!.stepIndex)})
      : locateZone(route, zone);
    const following = route && location ? nextZone(route, location) : undefined;
    // The saved cursor's step only describes where the player is while they are on the route; off it (a hideout,
    // a town the route doesn't visit) its instruction and next zone belong to some other place.
    const onTrack = onStep && !position!.offRoute && (!lateZone || !!location && matchesEntry(location.zone, position!.here));
    const nextName = (onTrack ? step?.zone : undefined) || following?.zone.zone;
    const instruction = onTrack && step ? splitCampaignHint(step.hint).instruction : '';
    const fallback = [...(instruction ? [instruction] : []), ...guideLines(zone, act, nextName)];
    const build = guideState.settings.showBuildLayer ? guideState.active : null;
    const buildZone = onTrack && position!.here ? position!.here : zone;
    const hints = zoneHints({zone, buildZone, level, route, build, act, fallbackGeneric: fallback, location});
    // With a route entry, the Exile-UI lines still add useful tips (they were the fallback otherwise).
    if (location) for (const line of guideLines(zone, act, nextName)) hints.push({layer: 'generic', kind: 'note', text: line});
    // Layout tells and skips from the curated campaign guide show in the zone column (ZoneCard), as short lines.
    // Gems to pick up now are drawn as icon chips (CampaignGemRow in the Build card), not as text hints.
    // Any build with a gem plan brings them (built-in starters carry theirs too), with or without a running timer.
    const gemPlan = build?.gemPlan;
    const gemRun = gemPlan && onStep && !run?.finished ? {steps, index: position!.stepIndex, plan: gemPlan, start, level} : null;
    return {
      zone, template: isManualActTemplate(step), route, location, following, act, hints, tagHint, build: guideState.active, explicitBuild: guideState.explicit,
      settings: guideState.settings, entities: entities ?? {}, stage: buildActNotes(guideState.active, act),
      nextName: stepNext?.zone || nextName, starter, gemRun, position,
      // The Campaign page's brief (campaignNow.tsx) for this step: same step, same area, same blocks.
      // Off the route (hideout, a zone the route doesn't visit) the saved step isn't where the player is,
      // so the Now card keeps the zone's own notes instead of a step from elsewhere.
      steps, start, step, stepNext, stepIndex: onStep && !position!.offRoute ? position!.stepIndex : -1,
      area: campaignArea(null, zone, onStep && !position!.offRoute ? position!.here : ''),
    };
  }, [guide, zone, level, act, step, stepNext, run, guideState, starter, steps, position, onStep, start, tagHint, entities]);
}
type CampaignView = ReturnType<typeof useCampaignView>;

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Run timer that repaints once a second, and only while running and visible. */
function RunClock({data}: {data: BandData}) {
  const run = data.snap?.run;
  const [tick, setTick] = useState(() => performance.now());
  useEffect(() => {
    if (!run?.running) return;
    let id: number | undefined;
    const sync = () => {
      if (id !== undefined) window.clearInterval(id);
      id = undefined;
      if (document.visibilityState === 'visible') {
        setTick(performance.now());
        id = window.setInterval(() => setTick(performance.now()), 1000);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {if (id !== undefined) window.clearInterval(id); document.removeEventListener('visibilitychange', sync);};
  }, [run?.running, data.snapAt]);
  if (!run || !run.steps.length) return <span className="hb-clock hb-clock-idle" title="Start a run on the Campaign tab">--:--:--</span>;
  const elapsed = run.elapsed + (run.running ? Math.max(0, tick - data.snapAt) : 0);
  return <span className={'hb-clock' + (run.running ? '' : ' hb-clock-paused')} title={run.finished ? 'Finished' : run.running ? 'Run time' : 'Paused'}>
    {clock(elapsed)}
    {run.running && !run.finished && <button type="button" className="hb-mini-btn" onClick={() => void call('action', {kind: 'split'})}>Split</button>}
  </span>;
}

/** ◀ Act · Zone ▶ with an Auto pill: switch the guide by hand, Client.txt takes over again on the next zone change. */
function ZoneSwitcher({data, view}: {data: BandData; view: CampaignView}) {
  const all = useMemo(() => flattenRoute(view.route), [view.route]);
  const index = view.location ? all.findIndex(l => l.actIndex === view.location!.actIndex && l.zoneIndex === view.location!.zoneIndex) : -1;
  const go = (step: number) => {
    const target = all[Math.max(0, Math.min(all.length - 1, (index < 0 ? 0 : index) + step))];
    if (target) void data.pinZone(target.zone.zone.split('|')[0]);
  };
  const acts = view.route?.acts ?? [];
  return <span className="hb-switch" role="group" aria-label="Guide zone">
    <button type="button" className="hb-mini-btn" onClick={() => go(-1)} disabled={!all.length} aria-label="Previous zone">◀</button>
    {acts.length > 0 && <select aria-label="Act" value={view.location?.act.id ?? ''} onChange={e => {
      const act = acts.find(a => a.id === e.target.value);
      if (act?.zones[0]) void data.pinZone(act.zones[0].zone.split('|')[0]);
    }}>
      {!view.location && <option value="">{ACT_META[view.act].shortLabel}</option>}
      {acts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>}
    <button type="button" className="hb-mini-btn" onClick={() => go(1)} disabled={!all.length} aria-label="Next zone">▶</button>
    <button type="button" className={'hb-mini-btn' + (data.pinned ? '' : ' hb-primary')} aria-pressed={!data.pinned}
      title={data.pinned ? `Manual: back to ${data.observedZone ? displayZone(data.observedZone) : 'Client.txt'}` : 'Follows Client.txt'}
      onClick={() => void data.pinZone(null)}>Auto</button>
  </span>;
}

/** Top strip: who and where, the route around you, timer, build and mode. One line plus the route chain. */
function CharacterRow({data, view}: {data: BandData; view: CampaignView}) {
  const {zone, level, areaLevel, who, mode, setMode} = data;
  const area = areaLevel && !data.pinned ? areaLevel : (zone ? Object.entries(levels).find(([name]) => zoneMatches(name, zone))?.[1] ?? (parseInt(String(view.location?.zone.areaLevel ?? ''), 10) || undefined) : undefined);
  const xp = mode === 'campaign' && level && area ? experience(level, area) : null;
  return <div className="hb-char-block">
    <div className="hb-row">
      <div className="hb-who">
        <b>{level ? `Lv ${level}` : 'Lv —'}</b>
        <span>{who ? `${who.name}${who.class ? ` · ${who.class}` : ''}` : view.starter?.title ?? 'Character'}</span>
        <small>{zone ? displayZone(zone) : 'Zone from Client.txt'}{area ? ` · area ${area}` : ''}{data.pinned ? ' · manual' : ''}</small>
        {xp && <small title="Estimated XP from the character and area levels" className={xp.percent < 100 ? 'hb-warn' : ''}>XP {xp.percent}%{xp.percent < 100 ? (xp.delta > 0 ? ' · overleveled, move on' : ' · underleveled, kill some packs') : ''}</small>}
      </div>
      {mode === 'campaign' && <ZoneSwitcher data={data} view={view}/>}
      {mode === 'campaign' && <RouteStrip data={data} view={view}/>}
      <div className="hb-side">
        <span className="hb-buttons">
          {mode === 'campaign' && <RunClock data={data}/>}
          {mode === 'campaign' && <span className={'hb-build-pill' + (view.build ? '' : ' hb-build-none')} title={view.build ? `${view.build.name}${view.explicitBuild ? ' · picked on the Builds tab' : ' · from the route starter'}` : 'Generic guide. Pick a build on the Builds tab.'}>
            {view.build ? view.build.name : 'Generic'}
          </span>}
          <span className="hb-mode-switch" role="group" aria-label="Bar mode">
            <button type="button" className={mode === 'campaign' ? 'hb-primary' : ''} aria-pressed={mode === 'campaign'}
              onClick={() => void setMode('campaign')}>Campaign</button>
            <button type="button" className={mode === 'endgame' ? 'hb-primary' : ''} aria-pressed={mode === 'endgame'}
              onClick={() => void setMode('endgame')}>Endgame</button>
            <button type="button" className={mode === 'uber' ? 'hb-primary' : ''} aria-pressed={mode === 'uber'}
              onClick={() => void setMode('uber')}>Uber</button>
          </span>
        </span>
        <small>{mode === 'uber' ? 'Uber endgame' : mode === 'endgame' ? 'Endgame' : view.location?.act.name ?? ACT_META[view.act].shortLabel}</small>
      </div>
    </div>
  </div>;
}

/** The route as one chain: done, current and the next zones. A dot marks zones with permanent rewards. */
function RouteStrip({data, view}: {data: BandData; view: CampaignView}) {
  const run = data.snap?.run;
  const fromRun = !!run?.steps.length && !data.pinned;
  const all = useMemo(() => flattenRoute(view.route), [view.route]);
  let items: {key: string; label: string; state: 'done' | 'now' | 'next'; title: string; reward: boolean}[] = [];
  if (fromRun) {
    const index = view.position && view.position.source !== 'pinned' ? view.position.stepIndex : run!.times.length;
    const from = Math.max(0, index - 2);
    items = run!.steps.slice(from, Math.min(run!.steps.length, index + 12)).map((step, k) => {
      const i = from + k;
      const rewards = step.zone ? rewardsAt(step.zone) : [];
      return {
        key: 'r' + i, label: step.zone ? displayZone(step.zone) : step.name, state: i < index ? 'done' : i === index ? 'now' : 'next',
        title: [step.name, splitCampaignHint(step.hint).instruction, ...rewards.map(r => `${r.reward}: ${r.task}`)].filter(Boolean).join('\n'),
        reward: rewards.some(r => r.pick === 'core'),
      };
    });
  } else if (all.length) {
    const at = view.location ? all.findIndex(l => l.actIndex === view.location!.actIndex && l.zoneIndex === view.location!.zoneIndex) : 0;
    const from = Math.max(0, at - 2);
    items = all.slice(from, from + 14).map((l, k) => ({
      key: 'g' + (from + k), label: displayZone(l.zone.zone.split('|')[0]), state: from + k < at ? 'done' : from + k === at ? 'now' : 'next',
      title: l.zone.steps.join('\n').replace(/\[\[[^\]|]+\|?([^\]]*)\]\]/g, '$1'), reward: !!l.zone.rewards?.length,
    }));
  }
  if (!items.length) return null;
  return <div className="hb-route" aria-label="Route">
    {items.map(item => <span key={item.key} className={'hb-route-step hb-route-' + item.state} title={item.title}>
      {item.label}{item.reward && <i className="hb-route-dot" aria-label="Permanent reward here"/>}
    </span>)}
  </div>;
}

function Card({kicker, tone, headerAction, className, children}: {
  kicker: React.ReactNode; tone?: 'now'; headerAction?: React.ReactNode; className?: string; children: React.ReactNode;
}) {
  return <section className={'hb-card' + (tone ? ' hb-card-' + tone : '') + (className ? ' ' + className : '')}>
    <header className="hb-card-head"><span>{kicker}</span>{headerAction}</header>
    {children}
  </section>;
}

async function pasteRegex(regex: string) {
  if (isTauri()) {
    await call('paste_regex_to_game', {query: regex});
    return;
  }
  await navigator.clipboard?.writeText(regex).catch(() => {});
}

/**
 * Hints rendered like the Campaign page: entity names become chips (gem art, boss highlight) through the
 * campaign tagger. `tips` adds the guide icon used by the generic tips column; build hints keep their kind marker.
 */
function HintList({hints, empty, tagHint, tips = false, max}: {hints: Hint[]; empty: string; tagHint?: (text: string) => string; tips?: boolean; max?: number}) {
  const [flash, setFlash] = useState('');
  if (!hints.length) return <p className="hb-empty">{empty}</p>;
  const shown = max ? hints.slice(0, max) : hints;
  return <ul className="hb-hints">
    {shown.map((hint, i) => <li key={i} className={'hb-hint hb-hint-' + hint.kind + (tips ? ' hb-campaign-tip' : '')}>
      {hint.kind === 'regex' && hint.regex
        ? <button type="button" className="hb-regex" title={`${hint.regex}\nClick: paste into the game's search box`}
          onClick={() => void pasteRegex(hint.regex!).then(() => setFlash(hint.regex!)).catch(e => setFlash(String(e)))}>
          <span>⌕ {hint.text}</span><code>{flash === hint.regex ? 'pasted ✓' : hint.regex}</code>
        </button>
        : <>{tips && <UiIcon name="guide" size={13} className="hb-tip-icon"/>}
          <HintText text={tagHint ? tagHint(hint.text) : hint.text} campaign={!!tagHint}/></>}
    </li>)}
  </ul>;
}

type VendorItem = {id: string; title: string; detail: string; tick?: boolean};

/**
 * Vendor advice in the bar: never scrolls. Two entries fit the card; the rest wait (their count shows) and
 * move up as the player ticks the first ones off. Text is tagged like the route hints, so items get their art.
 */
function VendorList({items, tagHint, onTick}: {items: VendorItem[]; tagHint: (text: string) => string; onTick: (id: string) => void}) {
  if (!items.length) return <p className="hb-empty">No vendor checks here.</p>;
  const shown = items.slice(0, 2), more = items.length - shown.length;
  return <div className={'hb-vendor-list' + (shown.length > 1 ? ' hb-vendor-two' : '')}>
    {shown.map(item => <div key={item.id} className="hb-vendor-item">
      <h3 title={item.title}>{item.title}</h3>
      <p><HintText text={tagHint(item.detail)} campaign/></p>
      {item.tick && <button type="button" aria-label={`Checked: ${item.title}`} onClick={() => onTick(item.id)}>✓ Checked</button>}
    </div>)}
    {more > 0 && <small className="hb-vendor-more">+{more} more after these</small>}
  </div>;
}

const lineKey = (text: string) => text.toLowerCase().replace(/\[\[[a-z]+:([^\]|]+)(?:\|[^\]]*)?\]\]/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The Route column, Exile UI style: short guide lines, one task each, with bosses, items and gems as chips.
 * The step's own instruction leads (as on the Campaign page), then the route's lines for this visit, then tips.
 */
function routeLines(view: CampaignView, brief: boolean): FitItem[] {
  // The step line above the list already names the step ("Enter The Titan Grotto"): don't repeat it.
  const seen = new Set<string>(brief && view.step ? [lineKey(view.step.name)] : []), items: FitItem[] = [];
  const add = (text: string, kind: 'step' | 'tip') => {
    const key = lineKey(text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push({key: kind + key, className: 'hb-line hb-line-' + kind, node: <>
      {kind === 'step' ? <span className="hb-line-mark" aria-hidden="true">›</span> : <UiIcon name="guide" size={13} className="hb-line-mark hb-tip-icon"/>}
      <span className="hb-line-text"><HintText text={view.tagHint(text)} campaign/></span>
    </>});
  };
  if (brief) add(splitCampaignHint(view.step?.hint ?? '').instruction, 'step');
  for (const hint of view.hints) if (hint.layer === 'generic' && hint.kind === 'step') add(hint.text, 'step');
  for (const hint of view.hints) if (hint.layer === 'generic' && hint.kind !== 'step' && hint.kind !== 'reward') add(hint.text, 'tip');
  return items;
}

const pickRank = (pick: string) => pick === 'core' ? 0 : pick === 'useful' ? 1 : 2;

/**
 * "In this zone": what to do and what to take here. Objectives as plain lines (no ticking: that stays on the
 * Campaign page, ticked ones drop out), rewards with their pictures, then skips. Ordered by importance, so when
 * the strip is short the optional and minor ones give way first.
 */
function ZoneCard({zone, except, routeKeys, tag, fallbackRewards}: {zone: string; except?: string; routeKeys: Set<string>; tag: (text: string) => string; fallbackRewards: string[]}) {
  const [mode] = useGuideMode();
  const {open: all, total} = useOpenObjectives(zone, except);
  // Objectives the Route column already says ("Talk to Una") are not repeated here.
  const open = all.filter(entry => !routeKeys.has(lineKey(entry.description.replace(/^Optional:\s*/i, ''))));
  const on = mode !== 'off';
  const rewards = on && zone ? rewardsAt(zone).slice().sort((a, b) => pickRank(a.pick) - pickRank(b.pick)) : [];
  const tricks = on && zone ? tricksAt(zone) : [];
  const optional = (description: string) => /^Optional:/i.test(description);
  const objective = (entry: (typeof open)[number]) => ({key: 'o' + entry.id, className: 'hb-line', node: <ObjectiveLine entry={entry} tag={tag}/>});
  const reward = (item: (typeof rewards)[number]) => ({key: 'r' + item.reward + item.task, className: 'hb-line', node: <RewardLine item={item}/>});
  const items: FitItem[] = on ? [
    ...rewards.filter(item => item.pick === 'core').map(reward),
    ...open.filter(entry => !optional(entry.description)).map(objective),
    ...open.filter(entry => optional(entry.description)).map(objective),
    ...rewards.filter(item => item.pick !== 'core').map(reward),
    ...(!rewards.length ? fallbackRewards.map(text => ({key: 'f' + text, className: 'hb-line', node: <span className="reward-line"><span className="reward-line-tag">Reward</span><span className="hb-line-text"><HintText text={tag(text)} campaign/></span></span>})) : []),
    ...tricks.map(trick => ({key: 't' + trick.title, className: 'hb-line', node: <span className="trick-line" data-type={trick.type} title={trick.how}>
      <span className="trick-line-mark">{trick.type === 'skip' ? '⚡ Skip' : '➜ Route'}</span><b>{trick.title}</b>{trick.saves && <small>{trick.saves}</small>}
    </span>})),
  ] : [];
  const kicker = total ? `In this zone · ${open.length ? open.length + ' to do' : 'all done'}` : 'In this zone';
  return <Card kicker={kicker} className="hb-col-generic">
    {items.length ? <FitList className="hb-lines" items={items}/> : <p className="hb-empty">{on ? 'Nothing to pick up here.' : 'Zone guide is off.'}</p>}
  </Card>;
}

const BUILD_MARK: Partial<Record<Hint['kind'], string>> = {gem: '◇', breakpoint: '!', boss: '☠'};

/** A build hint as one guide line; regex hints stay a button that pastes into the game's search box. */
function BuildHintLine({hint, tag}: {hint: Hint; tag: (text: string) => string}) {
  const [flash, setFlash] = useState('');
  if (hint.kind === 'regex' && hint.regex) return <button type="button" className="hb-regex" title={`${hint.regex}\nClick: paste into the game's search box`}
    onClick={() => void pasteRegex(hint.regex!).then(() => setFlash(hint.regex!)).catch(e => setFlash(String(e)))}>
    <span>⌕ {hint.text}</span><code>{flash === hint.regex ? 'pasted ✓' : hint.regex}</code>
  </button>;
  return <>
    <span className="hb-line-mark" data-kind={hint.kind} aria-hidden="true">{BUILD_MARK[hint.kind] ?? '•'}</span>
    <span className="hb-line-text"><HintText text={tag(hint.text)} campaign/></span>
  </>;
}

function LevelingRow({data, view}: {data: BandData; view: CampaignView}) {
  const {level, vendorDone, bonuses} = data;
  const zone = view.zone;
  const act = view.act;
  const lvl = level ?? 1;
  const checks = vendorChecks(view.starter?.id);
  const {now, next} = vendorStatus(checks, lvl, act, vendorDone);
  const vendorBuild = view.settings.showBuildLayer ? view.build : null;
  const buildAct = view.location?.act.id ?? act;
  const inTown = !!zone && isTownZone(zone);
  const buildChecks = buildVendorChecksFor(vendorBuild, zone, buildAct, level, vendorDone);
  const readyChecks = buildChecks.filter(check => check.ready);
  const nextCheck = buildChecks.find(check => !check.ready);
  // Out in the field the build's shopping for this act waits for the next town visit; show what to look for there.
  const townChecks = !buildChecks.length && !inTown
    ? buildVendorChecksFor(vendorBuild, zone, buildAct, level, vendorDone, {anyZone: true}).filter(check => check.ready) : [];
  const vendorNow = inTown && (!!now || readyChecks.length > 0);
  const actBonuses = PERMANENT_BONUSES.filter(b => BONUS_ACT[act].test(b.act) && b.category !== 'rune_well');
  const missing = actBonuses.filter(b => !bonuses.includes(b.id));
  const hereBonus = new Set(actBonuses.filter(b => zone && zoneMatches(b.zone, zone)).map(b => b.id));
  const buildHints = view.hints.filter(h => h.layer === 'build');

  async function tickVendor(id: string) {
    const list = [...vendorDone, id];
    data.setVendorDone(list);
    await write(VENDOR_KEY, list);
    await broadcast('character-stats-changed');
  }
  async function tickBonus(id: string) {
    const list = bonuses.includes(id) ? bonuses.filter(b => b !== id) : [...bonuses, id];
    data.setBonuses(list);
    await write(BONUS_KEY, list);
    await broadcast('character-stats-changed');
  }
  const title = view.template ? 'Act checklist · Manual split' : zone ? displayZone(zone) : 'Waiting for a zone entry';
  // On a route step the Route card starts with the Campaign page's step (same step, same instruction).
  const brief = view.stepIndex >= 0 && !!view.step;
  const routeItems = routeLines(view, brief);
  // The zone's guide entry (genericRoute.json) for this visit: its steps, tips and visual cues.
  const entry = !view.template && view.location?.zone.steps?.length ? view.location.zone : null;
  const parts = entry ? splitSteps(entry.steps) : null;
  // The active build's gems on this zone's gem rewards ("Skill Gem Lv1 → Contagion"), when the build layer is on.
  const gemCuts = entry && parts && view.settings.showBuildLayer ? linkGemRewards(entry.zone, parts.todo, view.build?.gemPlan) : undefined;
  const nextName = view.location?.act.id === 'act5' || view.location?.act.id === 'act6'
    ? view.following?.zone.zone : view.following?.zone.zone || view.nextName;
  const sideItems: FitItem[] = entry ? [
    ...(entry.cues ?? []).map((cue, i) => ({key: 'cue' + i, className: 'gs-row', node: <VisualCue cue={cue}/>})),
    ...tricksAt(entry.zone).map(trick => ({key: 'skip' + trick.title, className: 'gs-row', drop: 1, node: <span className="gs gs-tip gs-skip" title={trick.how}>
      <span className="gs-icon"><img alt="" src="/icons/guide/skip.png"/></span>
      <span className="gs-text"><b>{trick.title}</b>{trick.saves ? ' · ' + trick.saves : ''} — {trick.how}</span>
    </span>})),
    ...parts!.tips.map((tip, i) => ({key: 'tip' + i + tip, className: 'gs-row', drop: 2, node: <GuideTip step={tip}/>})),
  ] : [];
  return <HintTooltipLayer entities={view.entities} modifier={view.settings.previewModifier}>
    <div className="hb-strip" aria-label="Campaign strip">
      {entry && parts ? <>
        {/* The zone guide (genericRoute.json steps), domistae / CobraWeed style: one readable line per step. */}
        <Card kicker={<>{view.location?.act.name ?? ACT_META[act].shortLabel}{entry.areaLevel ? ' · lvl ' + entry.areaLevel : ''}{data.pinned ? ' · manual' : ''}</>} tone="now" className="hb-col-now hb-guide">
          <h3 title={title}>{title}{entry.town && <span className="hb-zone-tag">Town</span>}{entry.waypoint && <span className="hb-zone-tag"><img alt="" width="15" height="12" src="/icons/guide/waypoint.png"/>Waypoint</span>}</h3>
          <FitList className="hb-lines gs-list" items={stepItems(parts.todo, 's', gemCuts)}/>
          {nextName && <small className="hb-next hb-next-zone"><img alt="" width="16" height="16" src="/icons/guide/in-out2.png"/>Next → {displayZone(nextName)}</small>}
        </Card>
        <Card kicker="Visual cue · tips" className="hb-col-generic">
          {sideItems.length ? <FitList className="hb-lines gs-list" items={sideItems}/> : <p className="hb-empty">Nothing tricky here: follow the steps.</p>}
        </Card>
      </> : <>
        <Card kicker={<>Route · {view.location?.act.name ?? ACT_META[act].shortLabel}{data.pinned ? ' · manual' : ''}</>} tone="now" className="hb-col-now">
          <h3 title={title}>{title}</h3>
          {brief && <CampaignStepLine step={view.step}/>}
          {routeItems.length ? <FitList className="hb-lines" items={routeItems}/> : <p className="hb-empty">No route notes for this zone.</p>}
          {view.stepNext && brief ? <small className="hb-next"><CampaignStepLine step={view.stepNext} size={13} label={'Next → ' + view.stepNext.name}/></small>
            : view.nextName && <small className="hb-next">Next → {displayZone(view.nextName)}</small>}
        </Card>
  
        <ZoneCard zone={view.area || zone} except={brief ? view.step?.name : undefined} routeKeys={new Set(routeItems.map(item => item.key.replace(/^(step|tip)/, '')))} tag={view.tagHint} fallbackRewards={view.hints.filter(h => h.kind === 'reward').map(h => h.text)}/>
        </>}

      <Card kicker={view.build ? <>Build · {view.build.name}</> : 'Build'} className="hb-col-build">
        {view.gemRun && <CampaignGemRow steps={view.gemRun.steps} index={view.gemRun.index} plan={view.gemRun.plan} start={view.gemRun.start} level={view.gemRun.level}/>}
        {brief && <div className="hb-step-build"><HudStepHint at={{steps: view.steps, index: view.stepIndex}} instruction={false} gems={false}/></div>}
        {view.build
          ? <FitList className="hb-lines" items={[
            ...(view.stage?.summary ? [{key: 'stage', className: 'hb-line hb-line-stage', node: <HintText text={view.tagHint(view.stage.summary)} campaign/>}] : []),
            ...buildHints.map((hint, i) => ({key: 'b' + i + hint.text, className: 'hb-line',  node: <BuildHintLine hint={hint} tag={view.tagHint}/>})),
          ]}/>
          : <p className="hb-empty">No build picked · Builds tab</p>}
      </Card>

      <Card kicker={`Rewards · ${actBonuses.length ? `${actBonuses.length - missing.length}/${actBonuses.length}` : ACT_META[act].shortLabel}`} className="hb-col-rewards">
        {actBonuses.length ? <ul>{actBonuses.map(b => {
          const done = bonuses.includes(b.id);
          return <li key={b.id} className={hereBonus.has(b.id) ? 'hb-here-row' : ''}>
            <button type="button" className={done ? 'hb-done' : ''} aria-pressed={done} onClick={() => void tickBonus(b.id)} title={`${b.bossOrNpc} · ${b.zone}`}>
              <span>{b.reward}</span><small>{b.bossOrNpc} · {b.zone}</small>
            </button>
          </li>;
        })}</ul> : <p>{'No permanent rewards in this part.'}</p>}
      </Card>

      <Card kicker={vendorNow ? 'Vendor · now' : inTown || !zone ? 'Vendor' : 'Vendor · next town'} tone={vendorNow ? 'now' : undefined}
        className={'hb-col-vendor' + (buildChecks.length ? ' hb-vendor-relevant' : '')}>
        <VendorList tagHint={view.tagHint} onTick={id => void tickVendor(id)} items={[
          // The build's own advice for this town first, then what it needs at the next town, then the starter's checks.
          ...readyChecks.map(check => ({id: check.id, title: check.title, detail: check.detail, tick: true})),
          ...(nextCheck ? [{id: nextCheck.id, title: `From lv ${nextCheck.minLevel}: ${nextCheck.title}`, detail: nextCheck.detail}] : []),
          ...townChecks.map(check => ({id: check.id, title: `${displayZone(check.zone).replace(/ \([^)]*\)$/, '')}: ${check.title}`, detail: check.detail})),
          ...(now ? [{id: now.id, title: now.title, detail: now.detail, tick: true}]
            : !buildChecks.length && !townChecks.length && next ? [{id: next.id, title: `From lv ${next.level}: ${next.title}`, detail: next.detail}] : []),
        ]}/>
      </Card>
    </div>
  </HintTooltipLayer>;
}

/** Live 1-line market ticker shared by the Endgame and Uber bars (refreshes every 5 minutes while visible). */
function MarketStrip({nowMs}: {nowMs: number}) {
  const demo = !isTauri() && new URLSearchParams(location.search).get('demo') === '1';
  const [marketBar, setMarketBar] = useState<MarketBarState>({
    league: '',
    source: 'offline summary',
    received: 0,
    stale: true,
    items: OFFLINE_MARKET_ITEMS,
    pinned: demo ? DEMO_PINNED : [],
  });
  const catalogReady = useCurrencyCatalog();
  const [calc, setCalc] = useState<{id: string; name: string; price: number} | null>(null);

  // C2: 1-line endgame market ticker — refreshes every 5 minutes, paused when hidden.
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const loadMarketBar = async () => {
      try {
        const conn = await read<{host: string; token: string}>('connection', {host: 'http://127.0.0.1:4178', token: ''});
        const leagueState = await resolveInitialLeague(conn.host, conn.token);
        const pins = cleanBarPins(await read<unknown[]>(BAR_PINS_KEY, []).catch(() => []));
        const query = new URLSearchParams({league: leagueState.active});
        if (pins.length) query.set('pins', pins.join(','));
        const res = await fetch(
          conn.host + '/v1/market/bar?' + query,
          {
            headers: conn.token ? {Authorization: 'Bearer ' + conn.token} : {},
            signal: AbortSignal.timeout(4500),
          },
        );
        if (!res.ok) throw Error('HTTP ' + res.status);
        const body = await res.json() as MarketBarState;
        if (live && Array.isArray(body.items) && body.items.length) {
          setMarketBar(body);
          return;
        }
        if (live) {
          setMarketBar(prev => ({...prev, league: leagueState.active}));
        }
      } catch {
        const savedLeague = await read<string>('league', 'Runes of Aldur').catch(() => 'Runes of Aldur');
        if (live) {
          setMarketBar(prev => ({
            ...prev,
            league: savedLeague || 'Runes of Aldur',
            source: prev.received > 0 ? prev.source : 'offline summary',
            stale: true,
          }));
        }
      }
    };
    const sync = () => {
      if (timer !== undefined) window.clearInterval(timer);
      if (document.visibilityState === 'visible') {
        void loadMarketBar();
        timer = window.setInterval(() => void loadMarketBar(), 300_000);
      }
    };
    const sub = subscribe('league-changed', () => void loadMarketBar());
    const pinsSub = subscribe(BAR_PINS_EVENT, () => void loadMarketBar());
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      live = false;
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      void sub.then(stop => stop());
      void pinsSub.then(stop => stop());
    };
  }, []);

  // Endgame settles in Chaos, so that is the default unit; the pick is saved for later launches.
  const [currency, setCurrency] = useState<BarCurrency>('chaos');
  useEffect(() => {
    void read<BarCurrency | null>(BAR_CURRENCY_KEY, null).then(saved => {
      if (saved && BAR_CURRENCIES.includes(saved)) setCurrency(saved);
    }).catch(() => {});
  }, []);
  const pickCurrency = (next: BarCurrency) => {
    setCurrency(next);
    void write(BAR_CURRENCY_KEY, next).catch(() => {});
  };

  const ageMin = marketBar.received > 0 ? Math.max(0, Math.round((nowMs - marketBar.received) / 60000)) : null;
  const rates = marketBar.rates ?? ratesFromItems(marketBar.items);
  const offline = marketBar.received <= 0;
  const unit = BAR_CURRENCY_SHORT[currency];
  // Pinned slots first (named from the item catalog), then the standard orbs; at most seven prices.
  const named = (item: MarketBarItem, pinned: boolean) => pinned
    ? {...item, label: catalogReady ? currencyShortName(item.id) : item.label, name: catalogReady ? currencyName(item.id) : item.name}
    : item;
  const iconId = (item: MarketBarItem) => BAR_TARGETS.find(target => target.id === item.id)?.gggId ?? item.id;
  const entries = [
    ...(marketBar.pinned ?? []).map(item => ({item: named(item, true), pinned: true})),
    ...visibleBarItems(marketBar.items, currency).map(item => ({item, pinned: false})),
  ];
  const items = entries.flatMap(({item, pinned}) => {
    const price = convertBarPrice(item.priceEx, currency, rates);
    return price === null ? [] : [{item, pinned, price, change: barChangePct(item, currency, rates)}];
  }).slice(0, 7);
  const calcPrice = calc ? items.find(entry => entry.item.id === calc.id)?.price ?? calc.price : 0;

  return <><div className={'hb-market-strip' + (offline ? ' hb-market-offline' : '')} role="region" aria-label="Market bar">
    <span className="hb-market-tag">Market{marketBar.league ? ` · ${marketBar.league}` : ''}</span>
    <span className="hb-unit-switch" role="group" aria-label="Show prices in">
      {BAR_CURRENCIES.map(option => (
        <button key={option} type="button" aria-pressed={option === currency} className={option === currency ? 'hb-primary' : ''}
          title={`Show prices in ${BAR_CURRENCY_LABEL[option]}`} onClick={() => pickCurrency(option)}>{BAR_CURRENCY_SHORT[option]}</button>
      ))}
    </span>
    <ul className="hb-market-items">
      {items.length === 0 && <li className="hb-market-none">No {BAR_CURRENCY_LABEL[currency]} rate yet</li>}
      {items.map(({item, pinned, price, change}) => (
        <li key={item.id} className={pinned ? 'hb-pinned' : ''}>
          <button type="button" aria-label={`${item.name} ${formatBarPrice(price)} ${unit}`} className={calc?.id === iconId(item) ? 'hb-tick hb-tick-open' : 'hb-tick'}
            onClick={() => setCalc(open => open?.id === iconId(item) ? null : {id: iconId(item), name: item.name, price})}>
            <ItemIcon id={iconId(item)} size={18} link={false}
              note={`1 = ${formatBarPrice(price)} ${BAR_CURRENCY_LABEL[currency]}${change !== null ? ` · ${change > 0 ? '+' : ''}${change}% last hour` : ''} · click: calculator`}/>
            <strong>{formatBarPrice(price)}<em>{unit}</em></strong>
            {change !== null && Math.abs(change) >= 0.5 && (
              <i className={change > 0 ? 'hb-trend-up' : 'hb-trend-down'}>{change > 0 ? '▲' : '▼'}{Math.abs(change).toFixed(Math.abs(change) >= 10 ? 0 : 1)}%</i>
            )}
          </button>
        </li>
      ))}
    </ul>
    <small className="hb-market-meta">
      {offline ? 'offline · sample prices' : marketBar.source}{ageMin !== null ? ` · ${ageMin}m ago` : ''}
    </small>
  </div>
  {calc && calcPrice > 0 && <ExchangeCalcPanel key={calc.id + currency} itemId={calc.id} itemName={calc.name} pricePerItem={calcPrice}
    currency={currency} onClose={() => setCalc(null)}/>}
  </>;
}

function EndgameRow({data}: {data: ReturnType<typeof useBandData>}) {
  const {zone, endgameDone, toggleEndgameChecklist, selectedStage, chooseStage, session, resetSession} = data;
  const [strategies, setStrategies] = useState<FarmStrategySummary[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    void import('./farmStrategies.json').then(mod => {
      if (live) setStrategies(mod.default as FarmStrategySummary[]);
    }).catch(() => {});
    return () => {live = false;};
  }, []);

  // Refresh map timer every 5s only while band window is visible (F2 perf budget).
  useEffect(() => {
    let timer: number | undefined;
    const sync = () => {
      if (timer !== undefined) window.clearInterval(timer);
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
        timer = window.setInterval(() => setNowMs(Date.now()), 5000);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  const stage = activeEndgameStage(endgameDone, selectedStage);
  const progress = stageProgress(stage, endgameDone);
  const recommended = stage.recommendedStrategies
    .map(name => strategies.find(item => item.name === name) ?? {name})
    .slice(0, 3);
  const stats = computeMapSessionStats(session, nowMs);
  const inHideout = zone ? isHideoutZone(zone) : false;
  const inEndgameMap = zone ? isEndgameZone(zone) : false;

  return <div className="hb-endgame-wrap">
    <MarketStrip nowMs={nowMs}/>
    <div className="hb-cards hb-cards-endgame" aria-label="Endgame bar">
    <Card
      kicker={`Stage ${stage.stage} · ${stage.tierRange}`}
      tone="now"
      headerAction={<span className="hb-stage-tabs" role="group" aria-label="Atlas stage">
        {ENDGAME_STAGES.map(item => (
          <button key={item.id} type="button" className={item.stage === stage.stage ? 'hb-primary' : ''}
            aria-pressed={item.stage === stage.stage} title={`${item.tierRange}: ${item.titleRu}`}
            onClick={() => void chooseStage(item.stage === selectedStage ? null : item.stage)}>
            {item.stage}
          </button>
        ))}
      </span>}
    >
      <h3>{stage.titleRu}</h3>
      <ul className="hb-plain hb-actions-list">
        {stage.actionsRu.slice(0, 3).map((line, i) => <li key={i}>• {line}</li>)}
      </ul>
    </Card>

    <Card kicker={`Atlas checklist · ${progress.done}/${progress.total}`}>
      <ul>
        {stage.checklist.map(item => {
          const done = endgameDone.includes(item.id);
          return <li key={item.id}>
            <button type="button" className={done ? 'hb-done' : ''} aria-pressed={done} title={`${item.labelRu} (${item.enTerm})`}
              onClick={() => void toggleEndgameChecklist(item.id)}>
              <span>{item.labelRu}</span>
              <small>{item.enTerm}</small>
            </button>
          </li>;
        })}
      </ul>
    </Card>

    <Card kicker={`Farm now · ${stage.tierRange}`}>
      <ul className="hb-farm-list">
        {recommended.map(item => <li key={item.name} className="hb-farm-item">
          <div className="hb-farm-name">
            <b>{item.name}</b>
            {item.investment && <small>{item.investment}</small>}
          </div>
          <span className="hb-farm-links">
            {item.atlas && <a href={item.atlas} target="_blank" rel="noreferrer">Atlas ↗</a>}
            {item.video && <a href={item.video} target="_blank" rel="noreferrer">Video ↗</a>}
          </span>
        </li>)}
      </ul>
      <small className="hb-atlas-focus">Focus: {stage.atlasFocus.join(' · ')}</small>
    </Card>

    <Card
      kicker="Map session"
      headerAction={<button type="button" className="hb-mini-btn" onClick={() => void resetSession()}>Reset</button>}
    >
      <div className="hb-session-grid">
        <div><small>Maps</small><strong>{stats.mapsCompleted}</strong></div>
        <div><small>Maps/hr</small><strong>{stats.mapsPerHour || '—'}</strong></div>
        <div><small>Avg map</small><strong>{formatShortDuration(stats.avgMapMs)}</strong></div>
        <div><small>Hideout</small><strong>{stats.totalElapsedMs > 0 ? `${stats.hideoutSharePct}%` : '—'}</strong></div>
      </div>
      <small className="hb-session-zone">
        {zone
          ? inHideout
            ? `Hideout: ${displayZone(zone)}`
            : inEndgameMap
              ? `Map: ${displayZone(zone)}${stats.currentMapMs > 0 ? ` · ${formatShortDuration(stats.currentMapMs)}` : ''}`
              : `Zone: ${displayZone(zone)} (outside the Atlas)`
          : 'Waiting for a map change in Client.txt'}
      </small>
    </Card>
  </div>
  </div>;
}

/** A new attempt (timer Start or Reset) clears the bars' vendor and reward ticks, so they start from zero with the timer. */
export async function resetBandChecks() {
  await write(VENDOR_KEY, []);
  await write(BONUS_KEY, []);
  await broadcast('character-stats-changed');
}

/** Settings: helper bars on/off and hiding in-game panels together with the game. */
type UberSource =
  | {kind: 'copy'; report: MapModReport; at: number}
  | {kind: 'ocr'; report: OcrMapModReport; at: number};

/** Browser preview only (`?mode=uber&demo=1`): a juiced map, so the layout can be checked without the game. */
const DEMO_MAP_LINES = [
  '30% increased Gold found in Map',
  '48% increased Rarity of Items found in Map',
  '22% increased Pack Size in Map',
  'Map has 30% increased number of Rare Monsters',
  'Monsters deal 22% of Damage as Extra Fire',
  '-8% maximum Player Resistances',
  'Monsters have 60% increased Stun Buildup',
  '15% increased Experience gain',
];

const statText = (stat: KeyStat) => `${stat.value > 0 ? '+' : ''}${stat.value}%`;
/** "40% increased × 15% more" so the player sees why the total is bigger than the lines add up to. */
const statTitle = (stat: KeyStat) => stat.source === 'header'
  ? `${stat.label}: the game's own total from the map header`
  : stat.more !== 0
    ? `${stat.label}: ${stat.increased}% increased × ${stat.more}% more = ${stat.value}% (more multiplies, increased adds)`
    : `${stat.label}: ${stat.increased}% increased, summed over the map's mods`;

/** Uber endgame bar: market, the newest map source (Ctrl+C copy or OCR of the map panel) and run pace. No hints. */
function UberRow({data}: {data: ReturnType<typeof useBandData>}) {
  const {session, level, areaLevel} = data;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const demo = !isTauri() && new URLSearchParams(location.search).get('demo') === '1';
  const [latest, setLatest] = useState<UberSource | null>(() => demo ? {kind: 'ocr', report: analyzeMapModLines(DEMO_MAP_LINES), at: Date.now() - 120_000} : null);

  // Only a Ctrl+C made in PoE 2 or an OCR hotkey press reaches here; nothing is read in the background.
  useEffect(() => {
    if (!isTauri()) return;
    const copied = subscribe<{text: string}>('item-copied', payload => {
      const report = analyzeMapMods(payload.text);
      if (report) setLatest({kind: 'copy', report, at: Date.now()});
    });
    const ocr = subscribe<{lines: string[]}>('map-mods-ocr', payload => {
      setLatest({kind: 'ocr', report: analyzeMapModLines(payload.lines ?? []), at: Date.now()});
    });
    return () => {
      void copied.then(stop => stop());
      void ocr.then(stop => stop());
    };
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const sync = () => {
      if (timer !== undefined) window.clearInterval(timer);
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
        timer = window.setInterval(() => setNowMs(Date.now()), 5000);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  const stats = computeMapSessionStats(session, nowMs);
  const report = latest?.report ?? null;
  const mods = report?.mods ?? [];
  const valuable = mods.filter(mod => mod.kind === 'valuable');
  const danger = mods.filter(mod => mod.kind === 'danger');
  const neutralCount = mods.length - valuable.length - danger.length;
  const [lead, ...restStats] = report?.keyStats ?? [];
  const ageMin = latest ? Math.max(0, Math.round((nowMs - latest.at) / 60000)) : null;
  const sourceLabel = !latest ? '' : latest.kind === 'ocr' ? 'map panel' : latest.report.item === 'tablet' ? 'tablet copied' : 'waystone copied';
  // Loot index from rarity / quantity only; shown only when the map has one of them.
  const value = report && (report.totals.rarity !== null || report.totals.quantity !== null) ? mapValueIndex(report.totals) : null;
  const thisMapMs = session.activeMapStartedAt !== null ? nowMs - session.activeMapStartedAt : 0;
  const xp = level && areaLevel ? experience(level, areaLevel) : null;

  return <div className="hb-endgame-wrap hb-uber-wrap">
    <MarketStrip nowMs={nowMs}/>
    <div className="hb-cards hb-cards-uber" aria-label="Uber bar">
      <Card kicker="Map" tone="now" className="hb-uber-map"
        headerAction={latest ? <small>{sourceLabel}{ageMin !== null ? ` · ${ageMin}m ago` : ''}</small> : undefined}>
        {!report && <p className="hb-uber-empty">Copy a waystone (Ctrl+C) or press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> in a map to read its mods.</p>}
        {report && <>
          <div className="hb-stat-row">
            {lead && <span className={`hb-stat hb-stat-lead hb-stat-${lead.id}`} title={statTitle(lead)}>
              <b>{statText(lead)}</b><small>{lead.label}{lead.more !== 0 && lead.source === 'mods' ? ` · ${lead.more}% more` : ''}</small>
            </span>}
            {restStats.slice(0, 6).map(stat => (
              <span key={stat.id} className={`hb-stat hb-stat-${stat.id}`} title={statTitle(stat)}>
                <b>{statText(stat)}</b><small>{stat.label}{stat.more !== 0 && stat.source === 'mods' ? ` · ${stat.more}% more` : ''}</small>
              </span>
            ))}
            {value && <span className="hb-stat hb-stat-value" title={value.basis.join(' · ')}><b>×{value.multiplier}</b><small>Loot index</small></span>}
            {!lead && !value && <span className="hb-uber-empty">No loot scaling on this map</span>}
          </div>
          <ul className="hb-mod-list">
            {valuable.slice(0, 3).map((mod, i) => <li key={i} className={`hb-mod hb-mod-valuable hb-tier-${mod.tier ?? 'medium'}`} title={mod.reason}>{mod.line}</li>)}
          </ul>
          {(valuable.length > 3 || neutralCount > 0) && <small className="hb-uber-other">
            {valuable.length > 3 ? `+${valuable.length - 3} more valuable` : ''}{valuable.length > 3 && neutralCount > 0 ? ' · ' : ''}{neutralCount > 0 ? `${neutralCount} neutral` : ''}
          </small>}
        </>}
      </Card>

      <Card kicker={<>Danger{report ? <b className={danger.length ? 'hb-count-bad' : 'hb-count-ok'}>{danger.length}</b> : null}</>}
        className={'hb-uber-danger-card' + (danger.length ? ' hb-has-danger' : '')}>
        {!report && <p className="hb-uber-empty">Dangerous mods show here in red.</p>}
        {report && danger.length === 0 && <p className="hb-uber-safe">No dangerous mods for your rules</p>}
        {danger.length > 0 && <ul className="hb-mod-list">
          {danger.slice(0, 5).map((mod, i) => <li key={i} className="hb-mod hb-mod-danger" title={mod.reason}>{mod.line}</li>)}
        </ul>}
        {danger.length > 5 && <small className="hb-uber-other">+{danger.length - 5} more</small>}
      </Card>

      <Card kicker="Run" className="hb-uber-run">
        <div className="hb-run-grid">
          <div><small>This map</small><strong>{thisMapMs > 0 ? formatShortDuration(thisMapMs) : '—'}</strong></div>
          <div><small>Avg map</small><strong>{formatShortDuration(stats.avgMapMs)}</strong></div>
          <div><small>Maps / hr</small><strong>{stats.mapsPerHour || '—'}</strong></div>
          <div><small>Maps</small><strong>{stats.mapsCompleted}</strong></div>
          <div><small>Area</small><strong>{areaLevel ?? '—'}</strong></div>
          <div title={xp ? `Level ${level} in an area level ${areaLevel}: ${xp.percent}% experience` : 'Needs level and area level from Client.txt'}>
            <small>XP</small><strong className={xp && xp.percent < 100 ? 'hb-warn' : ''}>{xp ? `${xp.percent}%` : '—'}</strong>
          </div>
        </div>
      </Card>
    </div>
  </div>;
}

export function BandSettings() {
  const [state, setState] = useState<BandState>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isTauri()) return;
    let live = true;
    const load = () => call<BandState>('band_state').then(s => {if (live) setState(s);}).catch(e => setError(String(e)));
    const sub = subscribe('bands-changed', load);
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  if (!isTauri()) return null;
  const guard = (f: () => Promise<unknown>) => {setError(''); void f().catch(e => setError(String(e)));};
  return <fieldset className="band-settings">
    <legend>On top of the game</legend>
    <label><input type="checkbox" checked={state?.follow ?? true}
      onChange={e => {const follow = e.target.checked; guard(() => call('set_panels_follow_game', {enabled: follow}));}}/>
      Hide the HUD, mini guide and bars when the game is minimized or unfocused (Alt+Tab)</label>
    <label><input type="checkbox" checked={state?.enabled ?? false}
      onChange={e => {const enabled = e.target.checked; guard(() => call('set_help_bars', {enabled}));}}/>
      Info bars in the free space of widescreen mode. Toggled separately: <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F7</kbd> (F2 no longer opens them)</label>
    {error && <small role="alert">{error}</small>}
  </fieldset>;
}

/** One helper bar. Rust places it in the free strip above or below the narrow game window. */
export function HelperBand({position}: {position: 'top' | 'bottom'}) {
  const data = useBandData();
  const view = useCampaignView(data);
  const preview = new URLSearchParams(location.search).get('role') as Role | null;
  const [role, setRole] = useState<Role | null>(preview ?? (isTauri() ? null : position === 'top' ? 'character' : 'leveling'));
  useEffect(() => {
    if (!isTauri() || preview) return;
    let live = true;
    const load = () => call<BandState>('band_state').then(s => {if (live) setRole(s.role);}).catch(() => {});
    const sub = subscribe('bands-changed', load);
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  // Click-through bars ignore the mouse entirely; interactive bars take clicks but never the keyboard (Rust side).
  const clickThrough = view.settings.barInput === 'click-through';
  useEffect(() => {
    if (isTauri()) void call('set_band_input', {clickThrough}).catch(() => {});
  }, [clickThrough]);
  if (!role) return null;
  return <div role="complementary" className={`helper-band hb-${position} hb-role-${role}`} aria-label="Exile Desk info bar">
    <div className="hb-inner">
      {role !== 'leveling' && <CharacterRow data={data} view={view}/>}
      {role !== 'character' && (data.mode === 'endgame' ? <EndgameRow data={data}/> : data.mode === 'uber' ? <UberRow data={data}/> : <LevelingRow data={data} view={view}/>)}
    </div>
  </div>;
}
