// Live-search engine (Electron main). For each enabled watch: open GGG's live-search
// WebSocket, and on each ping fetch the listing details and emit an enriched ping to the
// renderer. Read-only discovery + the manual teleport POST — strictly human-triggered, no
// auto-buy. See docs/trading-rework-research.md for the locked design decisions.
//
// Speed and reliability:
//  - the instant a socket says "new ids", `trade:ping-raw` goes out so the renderer can play the
//    sound before the listing details are fetched (the fetch is hundreds of ms);
//  - the detail fetches go through a queue (pingqueue.js): a rate refusal parks them until the
//    budget window reopens instead of dropping the ping;
//  - every socket is heartbeated; one that has been silent too long is dropped and reconnected,
//    and reconnectAll() (system resume) re-opens every socket at once.
'use strict'
const { ignored } = require('../ignored.js')
const WebSocket = require('ws')
const { POE, poeRequest, poeJson, cookieHeader, userAgent } = require('./proxy.js')
const budget = require('./budget.js')
const { makePingQueue } = require('./pingqueue.js')

const MAX_SOCKETS = 20          // GGG closes excess live searches with code 1013
const { FETCH_MAX: FETCH_CHUNK } = require('./urls.js')   // /fetch takes at most 10 ids per call
const BACKOFF_BASE = 2000
const BACKOFF_MAX = 60000
const HEARTBEAT_MS = 30000      // ws ping cadence
const DEAD_MS = 75000           // nothing heard (message or pong) for this long = dead socket: drop + reconnect
const RECENT_MAX = 50           // pings remembered for the travel hotkey

const sockets = new Map()       // itemId -> { ws, slug, league, searchId, attempts, stopped, lastSeen, hb }
/** @type {(channel: string, payload: any) => void} */
let _sink = () => {}            // set by index.js: (channel, payload) => webContents.send

// Verbose per-event trace (startSearch / WS open / ping / stop / teleport). Off so production is
// quiet; flip this constant in a dev build to diagnose (no environment switch: CLAUDE.md
// "Configuration"). Failures still log.
const DBG = false
const dlog = (...a) => { if (DBG) console.log(...a) }

function setSink(fn) { _sink = fn }
function activeCount() { return sockets.size }

function emitState(extra = {}) {
  _sink('trade:engine-state', { active: sockets.size, activeIds: [...sockets.keys()], budgetMax: MAX_SOCKETS, queued: queue.size(), ...extra })
}

// ---- detail fetch queue ----------------------------------------------------------------------
const queue = makePingQueue({
  acquire: () => budget.acquire('trade-fetch'),
  run: (job) => _fetchChunk(job),
  onBlocked: (s, n) => { _sink('trade:engine-error', { reason: 'rate', quiet: true, message: `Rate limit: ${n} ping${n === 1 ? '' : 's'} queued, sending in ${s}s` }); emitState() },
  onDrop: (job, why) => dlog(`[trade] queue drop item=${job.itemId} why=${why}`),
})

async function _fetchChunk({ itemId, ids }) {
  const rec = sockets.get(itemId)
  if (!rec) return { rate: false }
  const path = `/api/trade2/fetch/${ids.join(',')}?query=${rec.searchId}&realm=poe2`
  const resp = await poeRequest({ path, referer: `${POE}/trade2/search/poe2/${encodeURIComponent(rec.league)}/${rec.searchId}` })
  budget.observe('trade-fetch', resp.status, resp.headers)
  if (resp.status === 429) return { rate: true, retryAfter: Number(resp.headers?.['retry-after']) || 10 }
  const data = poeJson(resp)
  for (const r of (data?.result || [])) {
    const ping = _normalize(itemId, rec, r)
    if (ping) { _remember(ping); _sink('trade:ping', ping) }
  }
  emitState()
  return { rate: false }
}

// ---- sockets ---------------------------------------------------------------------------------
async function startSearch(itemId, league, slug, type = 'search') {
  if (sockets.has(itemId)) return { ok: true, already: true }
  if (sockets.size >= MAX_SOCKETS) {
    _sink('trade:engine-error', { itemId, reason: 'budget', message: `Live-search cap reached (${MAX_SOCKETS}/${MAX_SOCKETS}). Stop one first.` })
    return { ok: false, reason: 'budget' }
  }
  dlog(`[trade] startSearch item=${itemId} league="${league}" type=${type} slug=${String(slug).slice(0, 12)}…`)
  const rec = { ws: null, slug, league, type, searchId: slug, attempts: 0, stopped: false, lastSeen: 0, hb: null, timer: null }
  sockets.set(itemId, rec)
  await _connect(itemId)
  emitState()
  return { ok: true }
}

function _stopHeartbeat(rec) { if (rec.hb) { clearInterval(rec.hb); rec.hb = null } }

async function _connect(itemId) {
  const rec = sockets.get(itemId)
  if (!rec || rec.stopped) return
  const url = `wss://www.pathofexile.com/api/trade2/live/poe2/${encodeURIComponent(rec.league)}/${rec.searchId}`
  const referer = `${POE}/trade2/search/poe2/${encodeURIComponent(rec.league)}/${rec.searchId}`
  let ws
  try {
    ws = new WebSocket(url, {
      headers: {
        'Cookie': await cookieHeader(),
        'User-Agent': userAgent(),
        'Origin': POE,
        'Referer': referer,
      },
      handshakeTimeout: 15000,
    })
  } catch (e) {
    _scheduleReconnect(itemId, `connect failed: ${e.message}`)
    return
  }
  if (rec.stopped || sockets.get(itemId) !== rec) { try { ws.terminate() } catch (e) { ignored('live-search:terminate', e) } return }
  rec.ws = ws
  const heard = () => { rec.lastSeen = Date.now() }

  ws.on('open', () => {
    rec.attempts = 0
    heard()
    _stopHeartbeat(rec)
    rec.hb = setInterval(() => {
      if (rec.ws !== ws) { clearInterval(rec.hb); return }
      if (Date.now() - rec.lastSeen > DEAD_MS) {
        console.log(`[trade] WS silent ${Math.round((Date.now() - rec.lastSeen) / 1000)}s item=${itemId}: reconnecting`)
        try { ws.terminate() } catch (e) { ignored('live-search:terminate', e) }   // → close → reconnect
        return
      }
      try { ws.ping() } catch (e) { ignored('live-search:ping', e) }
    }, HEARTBEAT_MS)
    dlog(`[trade] WS OPEN item=${itemId} (live, ${sockets.size}/${MAX_SOCKETS})`)
    _sink('trade:search-state', { itemId, state: 'live' })
    emitState()
  })
  ws.on('pong', heard)
  ws.on('message', (buf) => {
    heard()
    let msg
    try { msg = JSON.parse(buf.toString()) } catch { return }
    const ids = Array.isArray(msg.new) ? msg.new : (msg.result ? [msg.result] : [])
    if (!ids.length) return
    dlog(`[trade] PING item=${itemId} ids=${ids.length}`)
    // Sound first: the renderer alerts on this, before the details exist.
    _sink('trade:ping-raw', { itemId, count: ids.length, at: Date.now() })
    queue.enqueue(itemId, ids, FETCH_CHUNK)
  })
  ws.on('unexpected-response', (_req, res) => {
    const code = res.statusCode
    console.log(`[trade] WS unexpected-response item=${itemId} HTTP ${code}`)
    if (code === 401 || code === 403) {
      // Rejected: no longer live (it leaves the count) and not retried; the renderer offers the reconnect.
      rec.stopped = true
      clearTimeout(rec.timer)
      _stopHeartbeat(rec)
      if (sockets.get(itemId) === rec) sockets.delete(itemId)
      queue.dropItem(itemId)
      _sink('trade:search-state', { itemId, state: 'auth', message: 'Reconnect your PoE session' })
      emitState()
    } else _sink('trade:search-state', { itemId, state: 'error', message: `HTTP ${code}` })
    try { ws.terminate() } catch (e) { ignored('live-search:terminate', e) }
  })
  ws.on('close', (code) => {
    if (rec.ws === ws) { rec.ws = null; _stopHeartbeat(rec) }
    if (rec.stopped || sockets.get(itemId) !== rec) return
    if (rec.ws) return   // a newer socket already replaced this one (reconnectAll)
    dlog(`[trade] WS close item=${itemId} code=${code}`)
    if (code === 1013) { _sink('trade:search-state', { itemId, state: 'error', message: 'Too many live searches' }); _scheduleReconnect(itemId, '1013', 30000); return }
    _scheduleReconnect(itemId, `closed ${code}`)
  })
  ws.on('error', (e) => {
    console.log(`[trade] WS error item=${itemId}: ${String(e.message || e)}`)
    if (rec.stopped) return   // after an auth rejection or a stop: that state stands
    _sink('trade:search-state', { itemId, state: 'error', message: String(e.message || e) })
  })
}

function _scheduleReconnect(itemId, why, minDelay = 0) {
  const rec = sockets.get(itemId)
  if (!rec || rec.stopped) return
  clearTimeout(rec.timer)
  rec.attempts += 1
  const delay = Math.max(minDelay, Math.min(BACKOFF_BASE * 2 ** (rec.attempts - 1), BACKOFF_MAX))
  _sink('trade:search-state', { itemId, state: 'reconnecting', message: why, inMs: delay })
  rec.timer = setTimeout(() => _connect(itemId), delay)
}

// System resume / network change: every socket is suspect. Drop them all and connect again now,
// with a fresh backoff (a laptop that slept an hour must not wait out a 60 s backoff).
function reconnectAll(why = 'resume') {
  let n = 0
  for (const [itemId, rec] of sockets) {
    if (rec.stopped) continue
    clearTimeout(rec.timer)
    _stopHeartbeat(rec)
    rec.attempts = 0
    const old = rec.ws
    rec.ws = null
    if (old) { try { old.removeAllListeners('close'); old.on('error', () => {}); old.terminate() } catch (e) { ignored('live-search:terminate', e) } }
    _sink('trade:search-state', { itemId, state: 'reconnecting', message: why, inMs: 0 })
    // Stagger so 20 handshakes don't land in the same millisecond.
    rec.timer = setTimeout(() => _connect(itemId), 150 * n++)
  }
  return n
}

// ---- pings -----------------------------------------------------------------------------------
// A whisper/hideout token's expiry (its JWT exp, in ms), 0 when absent or unreadable.
function tokenExpiry(token) {
  let tokenExp = 0
  try { if (token) tokenExp = (JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString()).exp || 0) * 1000 } catch (e) { ignored('live-search:token-exp', e) }
  return tokenExp
}

const pingItem = (item) => ({ name: item.name || '', typeLine: item.typeLine || item.baseType || '', icon: item.icon || '' })

// Shape the fetch result into the renderer Ping.
function _normalize(itemId, rec, r) {
  if (!r || !r.listing) return null
  const L = r.listing
  const price = L.price ? { amount: L.price.amount, currency: L.price.currency } : null
  const acct = L.account || {}
  const online = acct.online ? (acct.online.status === 'afk' ? 'afk' : 'online') : 'offline'
  const item = r.item || {}
  const token = L.hideout_token || L.whisper_token || null
  const tokenExp = tokenExpiry(token)
  return {
    pingId: `p_${itemId}_${r.id}`,
    itemId, searchId: rec.searchId, listingId: r.id,
    item: pingItem(item),
    price,
    account: acct.name || acct.lastCharacterName || '',
    online,
    indexedAt: L.indexed ? Date.parse(L.indexed) : Date.now(),
    receivedAt: Date.now(),
    token, tokenExp,
    flags: { gone: Boolean(r.gone), inDemand: Boolean(L.in_demand) },
  }
}

// The newest pings with a travel token, for the in-game travel hotkey (newest first).
let recent = []
const used = new Set()   // pingIds already travelled to (by hotkey or the button)
function _remember(ping) {
  if (!ping.token) return
  recent = [ping, ...recent.filter(p => p.pingId !== ping.pingId)].slice(0, RECENT_MAX)
}
function markUsed(pingId) { if (pingId) { used.add(pingId); if (used.size > RECENT_MAX * 4) used.delete(used.values().next().value) } }

// The ping the hotkey would travel to: the newest one not yet used, token unexpired, seller not offline.
function freshestPing(now = Date.now()) {
  return recent.find(p => !used.has(p.pingId) && p.token && (!p.tokenExp || p.tokenExp > now + 2000) && p.online !== 'offline') || null
}

function stopSearch(itemId) {
  const rec = sockets.get(itemId)
  if (!rec) return
  rec.stopped = true
  clearTimeout(rec.timer)
  _stopHeartbeat(rec)
  try { rec.ws?.close() } catch (e) { ignored('live-search:close', e) }
  sockets.delete(itemId)
  queue.dropItem(itemId)
  dlog(`[trade] stopSearch item=${itemId} (live ${sockets.size}/${MAX_SOCKETS})`)
  emitState()
}

function stopAll() {
  for (const id of [...sockets.keys()]) stopSearch(id)
  queue.clear()
}

// The manual teleport (the PingButton's one click, or the travel hotkey's one press). One call per
// human action; POST the hideout_token to travel to the seller's hideout. Returns { success } or throws.
async function teleport(token, pingId) {
  await budget.acquire('trade-whisper')
  const resp = await poeRequest({
    method: 'POST', path: '/api/trade2/whisper',
    body: { token }, referer: `${POE}/trade2`,
  })
  budget.observe('trade-whisper', resp.status, resp.headers)
  if (resp.status === 429) throw new budget.RateLimitError(Number(resp.headers?.['retry-after']) || 30)
  const data = poeJson(resp) || {}
  dlog(`[trade] teleport -> HTTP ${resp.status} success=${Boolean(data.success)}`)
  if (pingId) markUsed(pingId)
  return { success: Boolean(data.success), status: resp.status }
}

// The travel hotkey: one press = one teleport to the freshest unused ping. Never raises the window;
// the result goes to the renderer (which updates that ping's button and says what happened).
async function hotkeyTeleport() {
  const p = freshestPing()
  if (!p) { _sink('trade:hotkey-teleport', { ok: false, reason: 'none' }); return { ok: false, reason: 'none' } }
  markUsed(p.pingId)
  _sink('trade:hotkey-teleport', { ok: null, pingId: p.pingId, state: 'sending' })
  try {
    const r = await teleport(p.token, p.pingId)
    const out = { ok: r.success, pingId: p.pingId, status: r.status, item: p.item, price: p.price }
    _sink('trade:hotkey-teleport', out)
    return out
  } catch (e) {
    const out = { ok: false, pingId: p.pingId, reason: e.code === 'RATE_LIMITED' ? 'rate' : 'error', retryAfter: e.retryAfter, message: String(e.message || e) }
    _sink('trade:hotkey-teleport', out)
    return out
  }
}

module.exports = { setSink, startSearch, stopSearch, stopAll, reconnectAll, teleport, hotkeyTeleport, freshestPing, markUsed, activeCount, emitState, _remember }
