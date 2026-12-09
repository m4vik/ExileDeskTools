import { useEffect, useState } from 'react'

// The app's own title bar on Windows (desktop/src/window-chrome.js): minimise / maximise / close drawn
// in the top bar, in the app's colours. Nothing when the window has its system frame (browser, macOS)
// or is docked inside Exile Desk (Exile Desk owns the window then).
const chrome = typeof window !== 'undefined' ? window.poe2desktop?.chrome : null

/** { framed, docked, maximized } — framed && !docked means: draw the bar's buttons and drag by it. */
export function useWindowChrome() {
  const [state, setState] = useState({ framed: false, docked: false, maximized: false, hosted: false })
  useEffect(() => {
    if (!chrome) return undefined
    let live = true
    chrome.state().then(s => { if (live && s) setState(s) }).catch(() => {})
    const off = chrome.onState(s => { if (s) setState(s) })
    return () => { live = false; off?.() }
  }, [])
  return state
}

const Icon = ({ d }) => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.1" /></svg>
)

// hosted: unpinned from Exile Desk — close hands the window back to Exile Desk's Trade page.
export default function WindowControls({ maximized, hosted = false }) {
  const closeLabel = hosted ? 'Back to Exile Desk' : 'Close'
  return (
    <div className="win-controls" role="group" aria-label="Window">
      <button type="button" className="win-btn" aria-label="Minimise" title="Minimise" onClick={() => chrome.minimize()}>
        <Icon d="M0.5 5.5h9" />
      </button>
      <button type="button" className="win-btn" aria-label={maximized ? 'Restore' : 'Maximise'} title={maximized ? 'Restore' : 'Maximise'} onClick={() => chrome.toggleMaximize()}>
        {maximized ? <Icon d="M2.5 2.5V0.5h7v7h-2M0.5 2.5h7v7h-7z" /> : <Icon d="M0.5 0.5h9v9h-9z" />}
      </button>
      <button type="button" className="win-btn close" aria-label={closeLabel} title={closeLabel} onClick={() => chrome.close()}>
        <Icon d="M0.5 0.5l9 9M9.5 0.5l-9 9" />
      </button>
    </div>
  )
}
