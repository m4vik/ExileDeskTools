import test from 'node:test'
import assert from 'node:assert/strict'
import { integerRatio, ratioText } from '../src/lib/intRatio.js'
import { confidenceBadge, spreadAlerts, newLeagues, isPermanentLeague } from '../src/lib/flip.js'

test('new leagues: first run records silently, then only new challenge leagues fire', () => {
  const first = newLeagues([{ id: 'Standard' }, { id: 'Fate of the Vaal' }], null)
  assert.deepEqual(first.fresh, [])
  const next = newLeagues([{ id: 'Standard' }, { id: 'Fate of the Vaal' }, { id: 'Return of the Ancients' },
    { id: 'HC Return of the Ancients' }, { id: 'Hardcore' }], first.known)
  assert.deepEqual(next.fresh.map(l => l.id), ['Return of the Ancients'])
  assert.ok(next.known.includes('HC Return of the Ancients'))
  assert.ok(isPermanentLeague('Standard') && isPermanentLeague('SSF Hardcore') && !isPermanentLeague('Dawn of the Hunt'))
})

test('exact integer rate', () => {
  const r = integerRatio(3)
  assert.equal(r.give, 1); assert.equal(r.get, 3); assert.equal(r.devPct, 0)
})

test('close fraction within tolerance, short is not longer than best', () => {
  const r = integerRatio(3.37)
  assert.ok(Math.abs(r.get / r.give / 3.37 - 1) < 0.001)
  assert.ok(Math.abs(r.short.devPct) <= 0.5)
  assert.ok(Math.max(r.short.give, r.short.get) <= Math.max(r.give, r.get))
})

test('rate below one enumerates the small side', () => {
  const r = integerRatio(0.0125)
  assert.equal(r.get, 1); assert.equal(r.give, 80)
})

test('floor never asks for more than the market gives', () => {
  for (const rate of [1.37, 2.71828, 0.333, 47.5, 0.0123]) {
    const r = integerRatio(rate, { side: 'floor' })
    assert.ok(r.get / r.give <= rate * (1 + 1e-9))
  }
})

test('bad rates', () => {
  for (const bad of [0, -1, Infinity, NaN, null, undefined]) assert.equal(integerRatio(bad), null)
  assert.equal(ratioText(0), '')
  assert.equal(ratioText(3), '1 → 3 (exact)')
})

test('confidence badge maps labels', () => {
  assert.equal(confidenceBadge({ label: 'few' }).text, 'few trades')
  assert.equal(confidenceBadge({ label: 'stable' }).text, 'stable')
  assert.equal(confidenceBadge(null), null)
})

test('spread alerts fire once when a watched pair crosses its threshold, re-arm after it closes', () => {
  const watches = [{ base: 'divine', quote: 'exalted', threshold_pct: 5 }]
  const rows = (pct) => [{ base: 'divine', quote: 'exalted', spread_pct: pct }]
  let armed = {}
  let r = spreadAlerts(watches, rows(6), armed)
  assert.equal(r.fire.length, 1); armed = r.armed
  r = spreadAlerts(watches, rows(7), armed)
  assert.equal(r.fire.length, 0); armed = r.armed     // still open: no repeat
  r = spreadAlerts(watches, rows(2), armed)
  assert.equal(r.fire.length, 0); armed = r.armed     // closed: re-armed
  r = spreadAlerts(watches, rows(5.5), armed)
  assert.equal(r.fire.length, 1)
})

test('spread alerts match either orientation of the pair', () => {
  const watches = [{ base: 'exalted', quote: 'divine', threshold_pct: 1 }]
  const r = spreadAlerts(watches, [{ base: 'divine', quote: 'exalted', spread_pct: 3 }], {})
  assert.equal(r.fire.length, 1)
})
