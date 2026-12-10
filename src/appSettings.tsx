// Settings → Updates and Settings → AI (MCP). Both drive Rust commands: src-tauri/src/updates.rs and
// src-tauri/src/mcp_bridge.rs (the MCP server itself is server/mcp.ts, docs/MCP.md).
import {useEffect, useState} from 'react';
import {call, isTauri, subscribe} from './native';
import './appSettings.css';

type UpdateInfo = {current: string; version: string | null; notes: string | null; date: string | null};
const AUTO_KEY = 'exile-desk:update-auto-check';

export const autoCheckEnabled = () => {
  try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch { return true; }
};

/** A quiet check some seconds after start; the Settings button shows a mark when a version is waiting. */
export function useStartupUpdateCheck(): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    // Only the main window (the HUD and overlay windows render App too, with a query string).
    if (!isTauri() || !autoCheckEnabled() || location.search) return;
    const timer = window.setTimeout(() => {
      void call<UpdateInfo>('update_check').then(info => setVersion(info.version)).catch(() => {});
    }, 15_000);
    return () => window.clearTimeout(timer);
  }, []);
  return version;
}

export function UpdatesSettings() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState<'check' | 'install' | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{downloaded: number; total: number | null} | null>(null);
  const [auto, setAuto] = useState(autoCheckEnabled);
  useEffect(() => {
    const sub = subscribe<{downloaded: number; total: number | null}>('update-progress', setProgress);
    return () => void sub.then(stop => stop());
  }, []);
  if (!isTauri()) return <p className="muted">Updates install in the desktop app.</p>;

  const check = async () => {
    setBusy('check');
    setError('');
    try { setInfo(await call<UpdateInfo>('update_check')); } catch (issue) { setError(String(issue)); } finally { setBusy(null); }
  };
  const install = async () => {
    setBusy('install');
    setError('');
    try { await call('update_install'); } catch (issue) { setError(String(issue)); setBusy(null); }
  };
  const toggleAuto = (on: boolean) => {
    setAuto(on);
    try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* ignore */ }
  };
  const percent = progress?.total ? Math.round(100 * progress.downloaded / progress.total) : null;

  return <div className="app-settings">
    <div className="app-settings-row">
      <span>{info ? info.version ? <>Version <b>{info.version}</b> is available (you have {info.current}).</> : <>Exile Desk {info.current} is the newest version.</> : 'Updates come from GitHub releases and are checked against the app’s signing key.'}</span>
      <span className="app-settings-actions">
        <button type="button" disabled={!!busy} onClick={() => void check()}>{busy === 'check' ? 'Checking…' : 'Check for updates'}</button>
        {info?.version && <button type="button" className="primary" disabled={!!busy} onClick={() => void install()}>
          {busy === 'install' ? percent !== null ? `Downloading ${percent}%` : 'Downloading…' : `Install ${info.version}`}</button>}
      </span>
    </div>
    {info?.version && info.notes && <pre className="app-settings-notes">{info.notes}</pre>}
    {info?.version && <p className="muted">Installing closes Exile Desk and ExileDesk Trade, updates both and starts the new version. Your settings and data stay.</p>}
    <label className="app-settings-check"><input type="checkbox" checked={auto} onChange={event => toggleAuto(event.target.checked)}/> Check when Exile Desk starts</label>
    {error && <p role="alert" className="app-settings-error">{error}</p>}
  </div>;
}

type McpState = {
  running: boolean; busy: boolean; port: number; localUrl: string | null; publicUrl: string | null; tunnel: boolean;
  error: string | null; command: string; args: string[]; codexConfig: string; codexConnected: boolean; cloudflaredInstalled: boolean;
};

function Copy({text, label = 'Copy'}: {text: string; label?: string}) {
  const [done, setDone] = useState(false);
  return <button type="button" onClick={() => void navigator.clipboard.writeText(text).then(() => {
    setDone(true);
    window.setTimeout(() => setDone(false), 1500);
  })}>{done ? 'Copied' : label}</button>;
}

export function McpSettings() {
  const [state, setState] = useState<McpState | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  useEffect(() => {
    if (!isTauri()) return;
    let live = true;
    const load = () => void call<McpState>('mcp_state').then(next => {if (live) setState(next);}).catch(issue => setError(String(issue)));
    load();
    const timer = window.setInterval(() => {if (!document.hidden) load();}, 3000);
    return () => {live = false; window.clearInterval(timer);};
  }, []);
  if (!isTauri()) return <p className="muted">The MCP server runs with the desktop app.</p>;
  if (!state) return error ? <p role="alert" className="app-settings-error">{error}</p> : null;

  const run = async (label: string, command: string, args?: Record<string, unknown>) => {
    setPending(label);
    setError('');
    try { setState(await call<McpState>(command, args)); } catch (issue) { setError(String(issue)); } finally { setPending(''); }
  };
  const stdio = JSON.stringify({command: state.command, args: state.args});

  return <div className="app-settings">
    <p className="muted">Codex can use local Trade data, save guide packs and prepare Live Search files. ChatGPT over HTTPS can validate guide packs and look up public prices, items and stats.</p>

    <h3>Codex</h3>
    <div className="app-settings-row">
      <span>{state.codexConnected ? <>Connected in <code>{state.codexConfig}</code>. Restart Codex to load it.</> : <>Adds Exile Desk to <code>{state.codexConfig || '~/.codex/config.toml'}</code>.</>}</span>
      <span className="app-settings-actions">
        <button type="button" className={state.codexConnected ? undefined : 'primary'} disabled={!!pending || !state.command}
          onClick={() => void run('codex', 'mcp_codex_connect')}>{state.codexConnected ? 'Write again' : 'Connect Codex'}</button>
        <Copy text={stdio} label="Copy command"/>
      </span>
    </div>

    <h3>ChatGPT</h3>
    <p className="muted">Remote requests and replies pass through Cloudflare and ChatGPT. Keep the connection address private.</p>
    <div className="app-settings-row">
      <span className="app-settings-status">
        <i data-on={state.tunnel ? '' : undefined} aria-hidden="true"/>
        {state.tunnel ? 'Remote access on: anyone with the address below can use these tools.' : state.busy || pending === 'start'
          ? (state.cloudflaredInstalled ? 'Starting the tunnel…' : 'Downloading cloudflared and starting the tunnel…') : 'Remote access off.'}
      </span>
      <span className="app-settings-actions">
        {state.tunnel || state.running
          ? <button type="button" disabled={!!pending} onClick={() => void run('stop', 'mcp_stop')}>Turn off</button>
          : <button type="button" className="primary" disabled={!!pending || state.busy} onClick={() => void run('start', 'mcp_start', {remote: true})}>Turn on</button>}
        <button type="button" disabled={!!pending} title="Every address given out before stops working"
          onClick={() => void run('rotate', 'mcp_rotate_token')}>New secret</button>
      </span>
    </div>
    {state.publicUrl && <div className="app-settings-url">
      <code>{state.publicUrl}</code><Copy text={state.publicUrl}/>
    </div>}
    {!state.publicUrl && state.localUrl && <>
      <p className="muted">Local address, only on this PC. Put your own HTTPS tunnel in front of it if the Cloudflare one is unavailable:</p>
      <div className="app-settings-url"><code>{state.localUrl}</code><Copy text={state.localUrl}/></div>
    </>}
    <ol className="app-settings-steps">
      <li>ChatGPT → Settings → Apps &amp; Connectors → Advanced → turn on Developer mode.</li>
      <li>Create a connector: name it Exile Desk, paste the address above as the MCP server URL, Authentication: No authentication.</li>
      <li>In a chat, pick the connector under “+” → Developer mode and ask for a guide template or currency price.</li>
    </ol>
    <p className="muted">The address changes every time remote access is turned on: update it in the connector. Turn remote access off when you are done.</p>
    {(error || state.error) && <p role="alert" className="app-settings-error">{error || state.error}</p>}
  </div>;
}
