'use strict'
// PoE Bulk Buyer (m4vik/v4) inside the embedded trade site.
//
// The extension is vendored unchanged in desktop/extensions/bulk-buyer and loaded into the
// session the Workspace <webview> and the open-trade pop-out share (defaultSession), so its panel
// ("who sells the most, buy in one click") appears on pathofexile.com/trade2 exactly as in Chrome.
// Owner-requested on/off switch (2026-12-09): the state lives in desktop-settings.json; turning it
// off unloads the extension and reloads open trade pages so the panel disappears at once.
const path = require('node:path')
const fs = require('node:fs')

const DIR_NAME = 'bulk-buyer'

// Electron can't load an extension from inside app.asar: packaged builds ship it as an
// extraResource; a dev launch reads it beside src/.
function extensionDir({ resourcesPath, appRoot }) {
  const candidates = [
    resourcesPath && path.join(resourcesPath, 'extensions', DIR_NAME),
    path.join(appRoot, 'extensions', DIR_NAME),
  ].filter(Boolean)
  return candidates.find(d => { try { return fs.statSync(path.join(d, 'manifest.json')).isFile() } catch { return false } }) || null
}

// Electron ≥ 36 moved the API to session.extensions; older builds keep it on the session itself.
const api = (ses) => ses.extensions || ses

/**
 * @param {{ session: Electron.Session, dir: string | null, log?: (...a: any[]) => void, onChange?: () => void }} deps
 */
function makeBulkBuyer({ session, dir, log = () => {}, onChange = () => {} }) {
  let loadedId = null
  let busy = Promise.resolve()

  const loaded = () => Boolean(loadedId)

  async function load() {
    if (loadedId || !dir) return loaded()
    try {
      const ext = await api(session).loadExtension(dir, { allowFileAccess: false })
      loadedId = ext.id
      log('[bulk-buyer] loaded', ext.name, ext.version)
    } catch (e) { log('[bulk-buyer] load failed:', String(e && e.message || e)) }
    return loaded()
  }

  async function unload() {
    if (!loadedId) return false
    try { api(session).removeExtension(loadedId) } catch (e) { log('[bulk-buyer] unload failed:', String(e && e.message || e)) }
    loadedId = null
    return false
  }

  // Serialised so a fast double-toggle can't load the extension twice.
  function set(enabled) {
    busy = busy.then(async () => {
      const before = loaded()
      const after = enabled ? await load() : await unload()
      if (before !== after) onChange()
      return after
    })
    return busy
  }

  return { set, loaded, available: () => Boolean(dir) }
}

module.exports = { makeBulkBuyer, extensionDir }
