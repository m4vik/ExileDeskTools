import defaultLeagues from '../shared/trade2Leagues.json';
import {pickActiveLeague} from '../shared/tradeRateLimit';
import {broadcast, read, write} from './native';

const LEAGUE_KEY = 'league';
const LEAGUE_MANUAL_KEY = 'league-manual';

export type ResolvedLeagueState = {
  active: string;
  leagues: string[];
  source: string;
};

/**
 * Resolves the active PoE 2 league automatically (ADR-008):
 * - If the user manually picked a league, respects it.
 * - Otherwise auto-detects the current live trading league (0.5.5 / 1.0+) from
 *   `/v1/leagues/active` (poe2scout / GGG) or falls back to `shared/trade2Leagues.json`.
 */
export async function resolveInitialLeague(host: string, token: string): Promise<ResolvedLeagueState> {
  const [saved, manual] = await Promise.all([
    read<string>(LEAGUE_KEY, ''),
    read<boolean>(LEAGUE_MANUAL_KEY, false),
  ]);

  let serverLeagues: string[] = [];
  let serverActive = '';
  let source = 'catalog 0.5.5';

  try {
    const res = await fetch(host + '/v1/leagues/active', {
      headers: token ? {Authorization: 'Bearer ' + token} : {},
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const body = await res.json() as {active?: string; leagues?: string[]; source?: string};
      if (Array.isArray(body.leagues) && body.leagues.length) {
        serverLeagues = body.leagues;
        serverActive = body.active || pickActiveLeague(body.leagues);
        source = body.source || 'API';
        await write('leagues:' + host, body.leagues);
      }
    }
  } catch {
    // Offline preview or market server not running yet — fall back to cached/default leagues
  }

  // ExileDesk Trade owns the league once it answers: its list is GGG's live one, and a league picked
  // here was already handed to it (setManualLeague), so the two apps always show the same league.
  const fromTrade = source === 'ExileDesk Trade' && !!serverActive;
  const cached = serverLeagues.length ? serverLeagues : await read<string[]>('leagues:' + host, []);
  const leagues = fromTrade ? serverLeagues : [...new Set([...cached, ...defaultLeagues.leagues].filter(Boolean))];
  const detectedActive = serverActive || pickActiveLeague(leagues, 'Standard');
  const active = fromTrade ? serverActive : manual && saved ? saved : (saved && !/^standard$/i.test(saved) ? saved : detectedActive);

  if (active && active !== saved) {
    await write(LEAGUE_KEY, active);
    await broadcast('league-changed');
  }
  return {active, leagues: [...new Set([active, ...leagues])], source};
}

export async function setManualLeague(nextLeague: string): Promise<void> {
  const clean = nextLeague.trim();
  if (!clean) return;
  await write(LEAGUE_KEY, clean);
  await write(LEAGUE_MANUAL_KEY, true);
  // One league for both apps: ExileDesk Trade follows (and its market crawl with it).
  try {
    const conn = await read<{host: string; token: string}>('connection', {host: 'http://127.0.0.1:4178', token: ''});
    await fetch(conn.host + '/v1/leagues/active', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...(conn.token ? {Authorization: 'Bearer ' + conn.token} : {})},
      body: JSON.stringify({league: clean}),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Trade not running: it keeps its own league until the next pick
  }
  await broadcast('league-changed');
}
