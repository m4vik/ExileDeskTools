// The app's own title bar on Windows (titleBarStyle 'hidden'): the renderer draws the window buttons
// in its top bar (frontend/src/components/WindowControls.jsx) and drags the window by that bar.
//
// Docked into Exile Desk (src-tauri/src/trade_app.rs) the window is a child of Exile Desk's window and
// must show no window buttons. Exile Desk tells us when it docks or undocks with a private window
// message, WM_APP + 0x2D1 (wParam 1 = docked, 0 = a normal window again); a Trade started with
// --exiledesk-embedded begins docked.
'use strict'
const { ipcMain } = require('electron')

const WM_DOCK_STATE = 0x8000 + 0x2D1

function attach(win, { docked = false } = {}) {
  const framed = process.platform === 'win32'   // the platforms where we draw the bar ourselves
  const state = { docked, maximized: false, framed }
  const push = () => {
    state.maximized = !win.isDestroyed() && win.isMaximized()
    if (!win.isDestroyed()) { try { win.webContents.send('chrome:state', { ...state }) } catch { /* window closing */ } }
  }
  if (process.platform === 'win32') {
    try {
      win.hookWindowMessage(WM_DOCK_STATE, (wParam) => {
        state.docked = wParam.length >= 4 ? wParam.readUInt32LE(0) !== 0 : false
        push()
      })
    } catch (e) { console.log('[chrome] dock hook unavailable:', String(e)) }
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

module.exports = { attach, WM_DOCK_STATE }
