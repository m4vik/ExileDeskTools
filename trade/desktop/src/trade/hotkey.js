// Global travel hotkey (default Ctrl/Cmd+G). System-wide: one press travels to the seller's hideout
// of the freshest live-search ping (engine.hotkeyTeleport) WITHOUT raising the app — the user stays
// in game. When no action is installed (setAction), it falls back to the old behaviour: raise the
// window onto Trading → Live with the newest ping's button focused. Re-bindable; fails gracefully if
// the combo is already taken by another app.
'use strict'
const { ignored } = require('../ignored.js')
const { globalShortcut } = require('electron')

let current = null
let action = null   // () => void — the travel action; null = focus the window

function setAction(fn) { action = typeof fn === 'function' ? fn : null }

function fire(getWin) {
  if (action) { try { action() } catch (e) { ignored('hotkey:action', e) } return }
  const w = getWin && getWin()
  if (!w) return
  if (w.isMinimized()) w.restore()
  w.show()
  w.focus()
  try { w.webContents.send('hotkey:focus-live') } catch (e) { ignored('hotkey:send-focus', e) }
}

const register = (getWin, combo) => { try { return globalShortcut.register(combo, () => fire(getWin)) } catch { return false } }

// Returns { ok, combo }. ok=false means the OS refused the combo (already in use); the previous combo,
// which Settings keeps showing and main keeps saved, is registered again so the hotkey keeps working.
function registerHotkey(getWin, combo) {
  const previous = current
  if (current) { try { globalShortcut.unregister(current) } catch (e) { ignored('hotkey:unregister', e) } current = null }
  if (!combo) return { ok: false, combo }
  const ok = register(getWin, combo)
  if (ok) current = combo
  else if (previous && register(getWin, previous)) current = previous
  return { ok, combo }
}

const DEFAULT_HOTKEY = 'CommandOrControl+G'

// The combo registered right now, or null (none started, or the OS refused it).
const registeredHotkey = () => current

// State reported by hotkey:get: the registered combo (or null), the saved/default combo, and whether it is active.
const hotkeyState = (saved) => ({
  combo: current,
  saved: saved || DEFAULT_HOTKEY,
  registered: current !== null,
})

function unregisterAll() { try { globalShortcut.unregisterAll() } catch (e) { ignored('hotkey:unregister-all', e) } current = null }
module.exports = { setAction, fire, DEFAULT_HOTKEY, registerHotkey, registeredHotkey, hotkeyState, unregisterAll }
