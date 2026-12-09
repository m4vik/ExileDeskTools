// Local-only diagnostics sink. ExileDesk Trade sends NOTHING off the machine: every former
// "telemetry" call site (backend spawn/exit, updater, login window, EE2 hooks, renderer diag
// bridge) funnels through installLog(), which now only writes to the main-process console log
// (visible in the dev console and captured by the in-memory log ring). The upstream Arbiter build
// posted these lines to its author's LAN server; that sender was removed in the fork.
'use strict'

let _enabled = () => false
let _version = () => '?'

// enabled(): boolean — the gate. version(): string — prefixed onto every line.
function configure({ enabled, version }) {
  if (enabled) _enabled = enabled
  if (version) _version = version
}

// marker = a short tag for the source (backend | update | login | ee2 | sidecar ...).
function installLog(marker, body, { max = 4000 } = {}) {
  try {
    if (!_enabled()) return
    const text = String(Array.isArray(body) ? body.join('\n') : body).slice(0, max)
    console.log(`[diag:${marker}] v${_version()} ${text}`)
  } catch { /* never throw from logging */ }
}

module.exports = { configure, installLog }
