// One-time carry-over from the upstream Arbiter user-data folder. The fork's productName is
// "ExileDesk Trade", so Electron stores everything under %APPDATA%/ExileDesk Trade. When that
// folder does not exist yet but an Arbiter one does, copy the user's state across (settings,
// backend data, saved searches in Local Storage, the trade-site login session) and skip the
// browser caches. Best-effort: any failure just means a fresh start, never a crash.
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const LEGACY_NAMES = ['Arbiter']
const SKIP = new Set(['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'GrShaderCache', 'ShaderCache', 'Crashpad', 'logs', 'blob_storage'])

function migrateUserData(app, log = () => {}) {
  try {
    const target = app.getPath('userData')
    if (fs.existsSync(target)) return false
    const appData = app.getPath('appData')
    for (const name of LEGACY_NAMES) {
      const src = path.join(appData, name)
      if (!fs.existsSync(src)) continue
      fs.mkdirSync(target, { recursive: true })
      for (const entry of fs.readdirSync(src)) {
        if (SKIP.has(entry) || /^Singleton/.test(entry) || /\.lock$/i.test(entry)) continue
        try { fs.cpSync(path.join(src, entry), path.join(target, entry), { recursive: true }) } catch (e) { log(`[migrate] skip ${entry}: ${e.message}`) }
      }
      log(`[migrate] copied user data from ${src}`)
      return true
    }
  } catch (e) { log(`[migrate] failed: ${e && e.message}`) }
  return false
}

module.exports = { migrateUserData }
