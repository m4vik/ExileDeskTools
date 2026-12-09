// Exile Desk's own title bar (the main window has no system frame: tauri.conf.json "decorations": false).
// Same look as ExileDesk Trade's bar (trade/frontend/src/components/WindowControls.jsx): app icon and
// name on the left, the whole bar drags the window (double-click maximises), and minimise / maximise /
// close drawn in the app's colours. Close goes through CloseRequested, so the quit dialog still asks.
import React, {useEffect, useState} from 'react';
import {getCurrentWindow} from '@tauri-apps/api/window';

const Glyph = ({d}: {d: string}) => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.1"/></svg>
);

export function WindowTitleBar({section}: {section?: string}) {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const win = getCurrentWindow();
    let live = true;
    const read = () => void win.isMaximized().then(m => { if (live) setMaximized(m); }).catch(() => {});
    read();
    const off = win.onResized(read);
    return () => { live = false; void off.then(fn => fn()); };
  }, []);
  const win = () => getCurrentWindow();
  return <div className="window-titlebar" data-tauri-drag-region>
    <img className="window-titlebar-icon" src="/app-icon.svg" alt="" width={18} height={18} data-tauri-drag-region/>
    <span className="window-titlebar-name" data-tauri-drag-region>Exile Desk</span>
    {section && <span className="window-titlebar-section" data-tauri-drag-region>{section}</span>}
    <span className="window-titlebar-fill" data-tauri-drag-region/>
    <div className="window-controls" role="group" aria-label="Window">
      <button type="button" className="window-btn" aria-label="Minimise" title="Minimise" onClick={() => void win().minimize()}>
        <Glyph d="M0.5 5.5h9"/>
      </button>
      <button type="button" className="window-btn" aria-label={maximized ? 'Restore' : 'Maximise'} title={maximized ? 'Restore' : 'Maximise'}
        onClick={() => void win().toggleMaximize()}>
        {maximized ? <Glyph d="M2.5 2.5V0.5h7v7h-2M0.5 2.5h7v7h-7z"/> : <Glyph d="M0.5 0.5h9v9h-9z"/>}
      </button>
      <button type="button" className="window-btn close" aria-label="Close" title="Close" onClick={() => void win().close()}>
        <Glyph d="M0.5 0.5l9 9M9.5 0.5l-9 9"/>
      </button>
    </div>
  </div>;
}
