// Trade page: ExileDesk Trade (the Electron trading desk) docked into Exile Desk, plus the trade journal.
// The Atlas / Trade mod picker now lives in ExileDesk Trade (Trading → Regex: waystones, tablets, relics,
// Must have / Include / Exclude, the Atlas presets). The in-game overlay, where Trade can't dock, keeps it.
//
// The docked window is a separate process placed over `.trade-dock` (src-tauri/src/trade_app.rs).
// It is a native child window, so it sits above the page: whenever the dock isn't what the user
// should see (another tab, a modal dialog, a hidden window) it is hidden.
import React, {lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {call, isTauri} from './native';
import {CurrencyIcon} from './currencyArt';
import {EmptyState} from './ui/components';
import {UiIcon} from './ui/icons';

const AtlasCatalog = lazy(() => import('./atlasCatalog').then(m => ({default: m.AtlasCatalog})));
const ExchangePlanner = lazy(() => import('./exchangePlanner'));
const TradeJournal = lazy(() => import('./tradeJournal').then(m => ({default: m.TradeJournal})));

type TradeState = {available: boolean; running: boolean; starting: boolean; pinned: boolean; source: string; error: string | null};

const views = [
  {id: 'desk', name: 'ExileDesk Trade', icon: 'exiledesk-trade'},
  {id: 'atlas', name: 'Atlas / Trade', icon: 'waystone'},
  {id: 'planner', name: 'Exchange planner', icon: 'chaos'},
  {id: 'journal', name: 'Trade journal', icon: 'artificers'},
] as const;
type View = (typeof views)[number]['id'];

const VIEW_KEY = 'exile-desk:trade-view';
const PIN_KEY = 'exile-desk:trade-pinned';

function storedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    if (views.some(item => item.id === v)) return v as View;
  } catch { /* storage unavailable */ }
  return 'desk';
}

function storedPinned(): boolean {
  try { return localStorage.getItem(PIN_KEY) !== '0'; } catch { return true; }
}

/** docked=false in the in-game overlay window: ExileDesk Trade docks into the main window only. */
export function TradePage({league, docked = true}: {league: string; docked?: boolean}) {
  const [stored, setView] = useState<View>(storedView);
  // A main window that last showed Atlas / Trade opens on the docked desk (Trading → Regex has it).
  const view: View = stored === 'atlas' && docked ? 'desk' : stored;
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* ignore */ } }, [view]);

  return <div className="trade-page">
    <nav className="ui-segmented trade-views" aria-label="Trade views">
      {views.filter(item => item.id !== 'atlas' || !docked).map(item => <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setView(item.id)}>
        <CurrencyIcon id={item.icon} size={18}/><span>{item.name}</span>
      </button>)}
    </nav>
    {view === 'desk' && (isTauri() && docked ? <TradeDock/> : isTauri() ? <EmptyState icon="exiledesk-trade" title="ExileDesk Trade lives in the Exile Desk window">
      Open the Trade page in the main Exile Desk window.
    </EmptyState> : <EmptyState icon="exiledesk-trade" title="ExileDesk Trade runs in the desktop app">
      Open Exile Desk on Windows to use live search, bulk buying, flips and arbitrage here.
    </EmptyState>)}
    {view === 'atlas' && <Suspense fallback={null}><AtlasCatalog leagueOverride={league || undefined}/></Suspense>}
    {view === 'planner' && <Suspense fallback={null}><ExchangePlanner key={league} league={league}/></Suspense>}
    {view === 'journal' && <Suspense fallback={null}><TradeJournal league={league}/></Suspense>}
  </div>;
}

function TradeDock() {
  const dock = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<TradeState>();
  const [pinned, setPinnedState] = useState(storedPinned);
  const [error, setError] = useState('');
  const last = useRef('');
  const pinnedRef = useRef(pinned);
  const pinBusy = useRef(false);
  // The page's pin follows the window: saved for the next start, mirrored in a ref for the poll.
  function adoptPinned(next: boolean) {
    pinnedRef.current = next;
    setPinnedState(next);
    try { localStorage.setItem(PIN_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  }

  // Where the dock is, in physical pixels of the window's client area, and whether it may show.
  const measure = useCallback(() => {
    const el = dock.current;
    if (!el) return {rect: null as number[] | null, visible: false};
    const r = el.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const modal = !!document.querySelector('dialog[open]');
    const visible = !document.hidden && !modal && r.width > 40 && r.height > 40;
    const rect = [Math.round(r.left * dpr), Math.round(r.top * dpr), Math.round(r.width * dpr), Math.round(r.height * dpr)];
    return {rect, visible};
  }, []);

  const sync = useCallback(async (force = false) => {
    const {rect, visible} = measure();
    const key = JSON.stringify([rect, visible]);
    if (!force && key === last.current) return;
    last.current = key;
    try { setState(await call<TradeState>('trade_place', {rect, visible})); } catch (e) { setError(String(e)); }
  }, [measure]);

  // Start (or find) Trade once, apply the saved pin, then keep the window glued to the dock.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // A running Trade knows where it is (closing its own window docks it back): follow it.
        // Otherwise apply the saved choice before it starts.
        const now = await call<TradeState>('trade_state');
        if (now.running) adoptPinned(now.pinned);
        else await call<TradeState>('trade_pin', {pinned});
        const s = await call<TradeState>('trade_start');
        if (alive) setState(s);
      } catch (e) { if (alive) setError(String(e)); }
      void sync(true);
    })();
    const onChange = () => void sync();
    window.addEventListener('resize', onChange);
    window.addEventListener('scroll', onChange, true);
    document.addEventListener('visibilitychange', onChange);
    const ro = new ResizeObserver(onChange);
    if (dock.current) ro.observe(dock.current);
    // Poll: the window appears seconds after launch, and modal dialogs open without an event we can hear.
    let polling = false;
    const timer = window.setInterval(async () => {
      if (polling || document.hidden) return;
      polling = true;
      try {
        await sync();
        if (!alive) return;
        const s = await call<TradeState>('trade_state');
        if (!alive) return;
        setState(prev => prev && prev.running === s.running && prev.starting === s.starting &&
          prev.error === s.error && prev.source === s.source && prev.available === s.available &&
          prev.pinned === s.pinned ? prev : s);
        // Docked back by Exile Desk (the window's close button), or unpinned elsewhere.
        if (s.running && !pinBusy.current && s.pinned !== pinnedRef.current) { adoptPinned(s.pinned); void sync(true); }
      } catch { /* retry on the next visible tick */ }
      finally { polling = false; }
    }, 1000);
    return () => {
      alive = false;
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, true);
      document.removeEventListener('visibilitychange', onChange);
      ro.disconnect();
      window.clearInterval(timer);
      void call('trade_place', {rect: null, visible: false}).catch(() => {});
    };
    // Runs once per mount: later pin changes go through setPinned.
  }, [sync]);

  // A window that just appeared needs the rect even though the dock didn't move.
  useLayoutEffect(() => { if (state?.running) void sync(true); }, [state?.running, sync]);

  async function setPinned(next: boolean) {
    adoptPinned(next);
    pinBusy.current = true;
    try { setState(await call<TradeState>('trade_pin', {pinned: next})); void sync(true); } catch (e) { setError(String(e)); }
    finally { pinBusy.current = false; }
  }

  async function start() {
    setError('');
    try { setState(await call<TradeState>('trade_start')); } catch (e) { setError(String(e)); }
  }

  const status = !state ? 'Looking for ExileDesk Trade…'
    : state.running ? (pinned ? 'Running' : 'Open in its own window')
    : state.starting ? 'Starting ExileDesk Trade…'
    : state.available ? 'Not running' : 'Not installed';

  return <section className="trade-dock-wrap">
    <div className="trade-dock-bar">
      <span className={`ui-badge ${state?.running ? 'ui-badge-positive' : ''}`}>{status}</span>
      <span className="trade-dock-spacer"/>
      {state && !state.running && !state.starting && state.available && <button type="button" className="primary" onClick={() => void start()}>Start</button>}
      {state?.running && (pinned
        ? <button type="button" onClick={() => void setPinned(false)} title="Move ExileDesk Trade to its own window"><UiIcon name="external" size={15}/>Unpin to window</button>
        : <button type="button" className="primary" onClick={() => void setPinned(true)} title="Dock ExileDesk Trade back into this page"><UiIcon name="pin" size={15}/>Pin here</button>)}
    </div>
    {(error || state?.error) && <p role="alert">{error || state?.error}</p>}
    <div ref={dock} className={`trade-dock ${pinned && state?.running ? 'live' : ''}`}>
      {!(pinned && state?.running) && (
        state && !state.available
          ? <EmptyState icon="exiledesk-trade" title="ExileDesk Trade was not found">
              Build it with Build-Exe.cmd (trade folder) or install ExileDesk Trade, then press Start.
            </EmptyState>
          : !pinned && state?.running
            ? <EmptyState icon="exiledesk-trade" title="ExileDesk Trade is in its own window" action={<button type="button" className="primary" onClick={() => void setPinned(true)}>Pin here</button>}/>
            : <EmptyState icon="divine" title={state?.starting ? 'Starting ExileDesk Trade…' : 'ExileDesk Trade'}>
                {state?.starting ? 'The first start takes a few seconds while its market service boots.' : null}
              </EmptyState>
      )}
    </div>
  </section>;
}
