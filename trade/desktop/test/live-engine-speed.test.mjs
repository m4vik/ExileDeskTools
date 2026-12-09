// Live engine speed + reliability: the sound-first raw ping, the rate-limit queue (a refused fetch is
// sent later, not dropped), the dead-socket heartbeat, reconnect-on-resume, and the in-game travel
// hotkey (freshest unused ping, never the window).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'

const require = createRequire(import.meta.url)
const stub = (path, exports) => {
  const id = require.resolve(path)
  require.cache[id] = /** @type {NodeJS.Module} */ (/** @type {unknown} */ ({ id, filename: id, loaded: true, exports }))
}

const opened = []
class FakeSocket extends EventEmitter {
  constructor(url) { super(); this.url = url; this.pings = 0; opened.push(this) }
  ping() { this.pings++ }
  terminate() { this.emit('close', 1006) }
  close() { this.emit('close', 1000) }
}
const jwt = (expS) => `h.${Buffer.from(JSON.stringify({ exp: expS })).toString('base64')}.s`
const requests = []
let refuse = 0
const whispers = []
stub('ws', FakeSocket)
stub('../src/trade/proxy.js', {
  POE: 'https://www.pathofexile.com',
  poeRequest: async (r) => {
    requests.push(r)
    if (r.method === 'POST') { whispers.push(r.body.token); return { status: 200, headers: {}, body: '{"success":true}' } }
    const ids = r.path.split('/fetch/')[1].split('?')[0].split(',')
    return { status: 200, headers: {}, body: JSON.stringify({ result: ids.map(id => ({ id, item: { name: `I-${id}`, icon: `/i/${id}.png` }, listing: { hideout_token: jwt(Math.floor(Date.now() / 1000) + 300), account: { name: 'S', online: { status: 'online' } }, price: { amount: 1, currency: 'divine' } } })) }) }
  },
  poeJson: (resp) => JSON.parse(resp.body),
  cookieHeader: async () => 'POESESSID=x', userAgent: () => 'test',
})
class RateLimitError extends Error { constructor(s) { super('rate'); this.retryAfter = s; this.code = 'RATE_LIMITED' } }
stub('../src/trade/budget.js', {
  acquire: async () => { if (refuse > 0) { refuse--; throw new RateLimitError(3) } },
  observe: () => {}, RateLimitError,
})

const engine = require('../src/trade/engine.js')
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => { setImmediate(r) }) }

test('a ping goes out raw first (sound), then as a listing; a refused fetch is queued and sent later', async (t) => {
  const sent = []
  engine.setSink((c, p) => sent.push([c, p]))
  t.after(() => engine.stopAll())
  await engine.startSearch('row1', 'Standard', 'slug1')
  const ws = opened.at(-1)
  ws.emit('open')
  refuse = 1
  ws.emit('message', Buffer.from(JSON.stringify({ new: ['L1'] })))
  assert.equal(sent.find(([c]) => c === 'trade:ping-raw')?.[1].itemId, 'row1', 'raw ping is synchronous with the socket message')
  await settle()
  assert.equal(sent.filter(([c]) => c === 'trade:ping').length, 0, 'refused: not fetched yet')
  assert.ok(sent.some(([c, p]) => c === 'trade:engine-error' && p.quiet && /queued/.test(p.message)))
  await new Promise(r => { setTimeout(r, 3100) })
  await settle()
  const pings = sent.filter(([c]) => c === 'trade:ping').map(([, p]) => p)
  assert.equal(pings.length, 1, 'the queued ping arrives once the window reopens')
  assert.equal(pings[0].item.icon, '/i/L1.png')
  engine.stopAll()
})

test('the travel hotkey takes the freshest unused ping, once', async (t) => {
  const sent = []
  engine.setSink((c, p) => sent.push([c, p]))
  t.after(() => engine.stopAll())
  await engine.startSearch('row2', 'Standard', 'slug2')
  const ws = opened.at(-1)
  ws.emit('open')
  ws.emit('message', Buffer.from(JSON.stringify({ new: ['A'] })))
  await settle()
  ws.emit('message', Buffer.from(JSON.stringify({ new: ['B'] })))
  await settle()
  assert.equal(engine.freshestPing().listingId, 'B')
  const r1 = await engine.hotkeyTeleport()
  assert.equal(r1.ok, true); assert.equal(r1.pingId, 'p_row2_B')
  const r2 = await engine.hotkeyTeleport()
  assert.equal(r2.pingId, 'p_row2_A', 'B was used; next press goes to A')
  whispers.length = 0
  const r3 = await engine.hotkeyTeleport()
  assert.equal(r3.pingId, 'p_row1_L1', 'older pings (any search) stay eligible while their token lives')
  const r4 = await engine.hotkeyTeleport()
  assert.deepEqual(r4, { ok: false, reason: 'none' })
  assert.ok(sent.some(([c, p]) => c === 'trade:hotkey-teleport' && p.reason === 'none'))
  engine.stopAll()
})

test('a silent socket is dropped and reconnected; resume reconnects every socket at once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() })
  engine.setSink(() => {})
  t.after(() => engine.stopAll())
  await engine.startSearch('row3', 'Standard', 'slug3')
  const ws = opened.at(-1)
  ws.emit('open')
  t.mock.timers.tick(30000)
  assert.ok(ws.pings >= 1, 'heartbeat ping')
  ws.emit('pong')
  t.mock.timers.tick(60000)
  assert.equal(opened.at(-1), ws, 'heard within the window: kept')
  t.mock.timers.tick(60000)   // no message/pong for >75 s → terminate → reconnect after backoff
  t.mock.timers.tick(2100)
  await settle()
  assert.notEqual(opened.at(-1), ws, 'a dead socket was replaced')
  const ws2 = opened.at(-1)
  ws2.emit('open')
  const n = engine.reconnectAll('resume')
  assert.equal(n, 1)
  t.mock.timers.tick(10)
  await settle()
  assert.notEqual(opened.at(-1), ws2, 'resume opened a fresh socket')
  engine.stopAll()
})
