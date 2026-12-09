// The integrated desktop keeps diagnostics in its local log.
// Run:  node --test desktop/test/
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const { configure, installLog } = await import('../src/telemetry.js')

test('diagnostics stay local, respect the gate and clamp the body', t => {
  const logged = t.mock.method(console, 'log', () => {})
  const network = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected network call') })
  configure({ enabled: () => false, version: () => '1.2.3' })
  installLog('update', 'checking')
  assert.equal(logged.mock.callCount(), 0)
  configure({ enabled: () => true })
  installLog('login', ['event', 'details'], { max: 5 })
  assert.deepEqual(logged.mock.calls[0].arguments, ['[diag:login] v1.2.3 event'])
  logged.mock.mockImplementation(() => { throw Error('closed console') })
  assert.doesNotThrow(() => installLog('backend', 'exit'))
  assert.equal(network.mock.callCount(), 0)
})

// Structural guards: one URL constant, no dead trade IPC surface.
const SRC = new URL('../src/', import.meta.url).pathname
const walk = (d) => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p] })
const files = walk(SRC).filter(f => f.endsWith('.js') && !f.includes('node_modules'))

test('the fork has no upstream LAN diagnostic host', () => {
  const hits = files.filter(f => readFileSync(f, 'utf8').includes('192.168.1.250'))
  assert.deepEqual(hits, [])
})

test('no sender bypasses the gate (no raw installlog fetch outside telemetry.js)', () => {
  const hits = files.filter(f => !f.endsWith('telemetry.js') && /api\/installlog/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(hits, [])
})

test('dead trade IPC surface is gone', () => {
  const preload = readFileSync(join(SRC, 'preload.js'), 'utf8')
  for (const dead of ['newSearch', 'describe', 'engineState:', 'onRateState']) assert.ok(!preload.includes(dead), dead)
  for (const live of ['onSearchState', 'onEngineError', 'startSearch', 'stopSearch', 'teleport', 'onPing']) assert.ok(preload.includes(live), live)
  const index = readFileSync(join(SRC, 'trade', 'index.js'), 'utf8')
  for (const dead of ['selftest', '__testping', 'trade:new-search', 'trade:describe', 'trade:engine-state']) assert.ok(!index.includes(dead), dead)
})

// ---- Batch 1: the renderer's narrow diag bridge ----
const { makeDiagBridge, DIAG_MARKERS } = await import('../src/diag-bridge.js')

test('diag bridge: allow-listed markers only, 300-char clamp, 30 lines/min budget, gate honoured', () => {
  const sent = []
  let t = 0
  const log = makeDiagBridge({ installLog: (m, l) => sent.push([m, l]), now: () => t })
  assert.deepEqual(DIAG_MARKERS, ['ee2', 'ws', 'sales', 'mods'])
  assert.equal(log('login', 'x'), false, 'unlisted marker dropped')
  assert.equal(log('ws', 42), false, 'non-string line dropped')
  assert.equal(log('ws', 'ws-load fail err="boom"'), true)
  assert.deepEqual(sent, [['ws', 'ws-load fail err="boom"']])
  log('ee2', 'y'.repeat(1000))
  assert.equal(sent[1][1].length, 300)
  for (let i = 0; i < 40; i++) log('ws', 'l' + i)
  assert.equal(sent.length, 30, '30 per minute, then dropped')
  t = 61_000
  assert.equal(log('ws', 'after'), true)
})

test('the Mods paste line has its marker; the 20s/2m/10m line reports pools from the tables, not the server-side refresh state', async () => {
  const { DIAG_MARKERS: M } = await import('../src/diag-bridge.js')
  assert.ok(M.includes('mods'), 'mods marker allow-listed')
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('../src/modsdiag.js', import.meta.url), 'utf8')
  assert.ok(!src.includes('mod_pools_state'), 'the desktop never runs the refresh: that state always read pools=0')
})
