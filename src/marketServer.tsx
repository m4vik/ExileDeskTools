import React, {useEffect, useState} from 'react';
import {call, isTauri} from './native';
import './marketServer.css';

type ServerState = {enabled: boolean; running: boolean};

/**
 * On/off switch for the bundled market server (Settings → Market server). Off = nothing polls
 * 127.0.0.1 and the server does no GGG/poe.ninja traffic. Prices for Vaal Street, info bars,
 * price check and crafting come from this server, so it stays its own setting.
 * In browser mode the server is started by hand (`npm run market`), so there is no switch.
 */
export function MarketServerSwitch() {
  const [state, setState] = useState<ServerState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isTauri()) return;
    void call<ServerState>('market_server_state').then(setState).catch(issue => setError(String(issue)));
  }, []);

  async function toggle(enabled: boolean) {
    setBusy(true);
    setError('');
    try {
      setState(await call<ServerState>('set_market_server', {enabled}));
    } catch (issue) {
      setError(String(issue));
    } finally {
      setBusy(false);
    }
  }

  if (!isTauri() || !state) return error ? <p role="alert">{error}</p> : null;
  return <div className="market-server-bar">
    <span className="market-server-dot" aria-hidden="true" data-off={state.enabled ? undefined : ''}/>
    <span>Bundled server {state.enabled ? (state.running ? 'running' : 'enabled') : 'off'}</span>
    <button type="button" className={state.enabled ? undefined : 'primary'} disabled={busy} onClick={() => void toggle(!state.enabled)}>
      {busy ? '…' : state.enabled ? 'Turn off' : 'Turn on'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

/** Settings → ExileDesk Trade: start it in the background with Exile Desk (its backend feeds the prices). */
export function TradeAutostartSwitch() {
  const [on, setOn] = useState<boolean>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isTauri()) return;
    void call<boolean>('trade_autostart', {}).then(setOn).catch(issue => setError(String(issue)));
  }, []);
  async function toggle() {
    setError('');
    try { setOn(await call<boolean>('trade_autostart', {enabled: !on})); } catch (issue) { setError(String(issue)); }
  }
  if (!isTauri() || on === undefined) return error ? <p role="alert">{error}</p> : null;
  return <div className="market-server-bar">
    <span className="market-server-dot" aria-hidden="true" data-off={on ? undefined : ''}/>
    <span>{on ? 'Starts with Exile Desk' : 'Starts when you open the Trade page'}</span>
    <button type="button" onClick={() => void toggle()}>{on ? 'Turn off' : 'Turn on'}</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
