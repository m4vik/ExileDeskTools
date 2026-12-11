import {zoneMatches} from './campaignZoneMatch.ts';
import type {GuideAct, ZoneGuide} from './guide/schema.ts';
import type {LocationTime} from './campaignLocationTimes.ts';

function matchesZone(zone: ZoneGuide, observed: string): boolean {
  return zoneMatches(zone.zone, observed) || (!!zone.areaId && zoneMatches(zone.areaId, observed));
}

/** A zone visit comes from Client.txt timing, regardless of optional quest completion. */
export function lateActProgress(guide: GuideAct, locations: readonly LocationTime[], observed = '') {
  const rows = guide.zones.map(zone => {
    const current = matchesZone(zone, observed);
    const visits = locations.filter(location => matchesZone(zone, location.zone));
    return {
      zone,
      current,
      visited: current || visits.length > 0,
      durationMs: visits.length ? visits.reduce((sum, visit) => sum + visit.duration, 0) : null,
    };
  });
  const visited = rows.filter(row => row.visited).length;
  return {guide, rows, visited, current: rows.some(row => row.current)};
}

export type LateActProgress = ReturnType<typeof lateActProgress>;
