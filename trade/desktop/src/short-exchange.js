'use strict'
const fs = require('node:fs')
const path = require('node:path')

// Only this data key crosses into Trade. The SQLite connection is read-only and short-lived.
function shortExchangeBooks(profile = process.env.EXILE_DESK_PROFILE ||
  (process.env.APPDATA && path.join(process.env.APPDATA, 'work.exiledesk.personal'))) {
  if (!profile) return []
  const file = path.join(profile, 'desk.sqlite')
  if (!fs.existsSync(file)) return []
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const row = db.prepare('SELECT v FROM kv WHERE k = ? AND length(v) <= 524288').get('short-exchange-books-v1')
    return row ? JSON.parse(row.v) : []
  } finally {
    db.close()
  }
}

module.exports = { shortExchangeBooks }
