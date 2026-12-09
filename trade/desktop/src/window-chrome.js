// The app's own title bar on Windows (titleBarStyle 'hidden'): the renderer draws the window buttons
// in its top bar (frontend/src/components/WindowControls.jsx) and drags the window by that bar.
//
// Docked into Exile Desk (src-tauri/src/trade_app.rs) the window is a child of Exile Desk's window and
// must show no window buttons. Exile Desk tells us when it docks or undocks with a private window
// message, WM_APP + 0x2D1:
//   wParam 1 = docked, 0 = a normal (unpinned) window again,
//   wParam 2 = Exile Desk is quitting: the next close really closes.
// A Trade started with --exiledesk-embedded begins docked.
//
// Unpinned from Exile Desk, the window's close button (and Alt+F4) does not quit Trade: the window
// hides, and Exile Desk, seeing its unpinned Trade hidden, docks it back into its Trade page. Only when
// the host is gone (it crashed) or never docked us does close quit as usual.
'use strict'
// electron is required inside attach() so the pure parts load in plain-node tests.

const WM_DOCK_STATE = 0x8000 + 0x2D1
const DOCK_RELEASE = 2

/** True when the process that launched us is still alive (Exile Desk started us with --exiledesk-embedded). */
function parentAlive() {
  try { process.kill(process.ppid, 0); return true } catch (e) { return e && e.code === 'EPERM' }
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

function attach(win, { docked = false, embedded = docked } = {}) {
  const { app, ipcMain } = require('electron')
  const framed = process.platform === 'win32'   // the platforms where we draw the bar ourselves
  const state = { docked, maximized: false, framed, hosted: embedded }
  let quitting = false
  // Launched by Exile Desk: its pid is our parent. Found running and docked later: we don't know the
  // host's pid, and Exile Desk sends DOCK_RELEASE before it goes, so trust it.
  const hostAlive = () => (embedded ? parentAlive() : true)
  const push = () => {
    state.maximized = !win.isDestroyed() && win.isMaximized()
    if (!win.isDestroyed()) { try { win.webContents.send('chrome:state', { ...state }) } catch { /* window closing */ } }
  }
  if (process.platform === 'win32') {
    try {
      win.hookWindowMessage(WM_DOCK_STATE, (wParam) => {
        const v = wParam.length >= 4 ? wParam.readUInt32LE(0) : 0
        if (v === DOCK_RELEASE) { state.hosted = false; state.docked = false; quitting = true }
        else { state.docked = v !== 0; state.hosted = true }
        push()
      })
    } catch (e) { console.log('[chrome] dock hook unavailable:', String(e)) }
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

module.exports = { attach, closeAction, WM_DOCK_STATE, DOCK_RELEASE }
