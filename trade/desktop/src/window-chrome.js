// The app's own title bar on Windows (titleBarStyle 'hidden'): the renderer draws the window buttons
// in its top bar (frontend/src/components/WindowControls.jsx) and drags the window by that bar.
//
// Docked into Exile Desk (src-tauri/src/trade_app.rs) the window is a child of Exile Desk's window and
// must show no window buttons. Exile Desk tells us when it docks or undocks with a private window
// message, WM_APP + 0x2D1:
//   wParam 0 = a normal (unpinned) window again,
//   wParam 1 = docked,
//   wParam 2 = Exile Desk is quitting: the next close really closes,
//   wParam 3 = the docked window was just shown on the page: Electron has to show and paint it too
//              (after a close or a minimise Electron still thinks the window is hidden or minimised, and
//              Chromium would leave it grey).
// A Trade started with --exiledesk-embedded begins docked and gets Exile Desk's pid (--exiledesk-host=N).
//
// Unpinned from Exile Desk, the window's close button (and Alt+F4) does not quit Trade: the window
// hides, and Exile Desk, seeing its unpinned Trade hidden, docks it back into its Trade page. Minimise
// is a normal minimise. Only when the host is gone (it crashed) or never docked us does close quit.
'use strict'
// electron is required inside attach() so the pure parts load in plain-node tests.

const WM_DOCK_STATE = 0x8000 + 0x2D1
const DOCK_RELEASE = 2
const DOCK_SHOWN = 3
const WM_SETFOCUS = 0x0007

/** The pid Exile Desk passed on the command line, or 0. */
function hostPidFromArgs(argv = process.argv) {
  const arg = argv.find(a => a.startsWith('--exiledesk-host='))
  const pid = arg ? Number(arg.slice('--exiledesk-host='.length)) : 0
  return Number.isInteger(pid) && pid > 0 ? pid : 0
}

/** True when a process with this pid exists (EPERM: it exists, we just may not signal it). */
function pidAlive(pid) {
  try { process.kill(pid, 0); return true } catch (e) { return !!e && e.code === 'EPERM' }
}

/**
 * Decides what closing the window does. Exported for tests.
 * @param {{ hosted: boolean, docked: boolean, quitting: boolean, hostAlive: boolean }} s
 * @returns {'close' | 'return'}
 */
function closeAction(s) {
  if (s.quitting || !s.hosted || !s.hostAlive) return 'close'
  return 'return'   // docked (shouldn't get a close) or unpinned: go back to Exile Desk
}

function attach(win, { docked = false, embedded = docked, hostPid = hostPidFromArgs() } = {}) {
  const { app, ipcMain } = require('electron')
  const framed = process.platform === 'win32'   // the platforms where we draw the bar ourselves
  const state = { docked, maximized: false, framed, hosted: embedded }
  let quitting = false
  // Exile Desk passes its pid. Without it (an older Exile Desk) fall back to the parent process.
  const parentPid = process.ppid
  const hostAlive = () => (!embedded ? true : hostPid ? pidAlive(hostPid) : pidAlive(parentPid))
  const push = () => {
    state.maximized = !win.isDestroyed() && win.isMaximized()
    if (!win.isDestroyed()) { try { win.webContents.send('chrome:state', { ...state }) } catch { /* window closing */ } }
  }
  if (process.platform === 'win32') {
    try {
      win.hookWindowMessage(WM_DOCK_STATE, (wParam) => {
        const v = wParam.length >= 4 ? wParam.readUInt32LE(0) : 0
        if (v === DOCK_RELEASE) { state.hosted = false; state.docked = false; quitting = true }
        else if (v === DOCK_SHOWN) {
          // Exile Desk drew the window on its page. Sync Electron's view of it (restore / show without activating).
          if (!win.isDestroyed() && state.docked) { try { win.showInactive() } catch { /* closing */ } }
          return push()
        }
        else { state.docked = v !== 0; state.hosted = true }
        push()
      })
    } catch (e) { console.log('[chrome] dock hook unavailable:', String(e)) }
    // Docked, the window is a child and never activated: Exile Desk hands it the keyboard on a click
    // (trade_app.rs, focus_on_click) and the page must take it, or typed keys reach no field.
    try {
      let pending = false
      win.hookWindowMessage(WM_SETFOCUS, () => {
        if (!state.docked || pending) return
        pending = true
        setImmediate(() => {
          pending = false
          if (!win.isDestroyed() && !win.webContents.isFocused()) { try { win.webContents.focus() } catch { /* closing */ } }
        })
      })
    } catch (e) { console.log('[chrome] focus hook unavailable:', String(e)) }
  }
  app.on('before-quit', () => { quitting = true })
  win.on('close', (e) => {
    if (closeAction({ hosted: state.hosted, docked: state.docked, quitting, hostAlive: hostAlive() }) !== 'return') return
    e.preventDefault()
    returnToHost()
  })
  // Hidden = "take me back": Exile Desk polls its unpinned Trade and re-docks a hidden one.
  function returnToHost() {
    if (win.isDestroyed()) return
    if (win.isFullScreen()) win.setFullScreen(false)
    win.hide()
  }
  for (const ev of ['maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) win.on(ev, push)
  win.webContents.on('did-finish-load', push)

  const own = (e) => e.sender === win.webContents
  ipcMain.removeHandler('chrome:state')
  for (const ch of ['chrome:minimize', 'chrome:toggle-maximize', 'chrome:close']) ipcMain.removeAllListeners(ch)
  ipcMain.handle('chrome:state', (e) => (own(e) ? { ...state, maximized: win.isMaximized() } : null))
  ipcMain.on('chrome:minimize', (e) => { if (own(e) && !state.docked) win.minimize() })
  ipcMain.on('chrome:toggle-maximize', (e) => { if (own(e) && !state.docked) { if (win.isMaximized()) win.unmaximize(); else win.maximize() } })
  ipcMain.on('chrome:close', (e) => { if (own(e) && !state.docked) win.close() })
  return state
}

module.exports = { attach, closeAction, hostPidFromArgs, WM_DOCK_STATE, DOCK_RELEASE, DOCK_SHOWN }
