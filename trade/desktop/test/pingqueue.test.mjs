// desktop/src/trade/pingqueue.js: a rate-limited live ping is queued (not dropped) and fetched once the
// budget window reopens; newest first; stale jobs expire; a stopped search's jobs go away.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { makePingQueue } = require('../src/trade/pingqueue.js')

// A controllable clock + timer list, so retry timing is deterministic.
/** @param {{ refuse?: number, retryAfter?: number, rate429?: number, concurrency?: number, maxAgeMs?: number }} [o] */
function harness({ refuse = 0, retryAfter = 5, rate429 = 0, concurrency = 1, maxAgeMs = undefined } = {}) {
  let t = 1000
  const timers = []
  const ran = [], dropped = [], blocked = []
  let refusals = refuse, rates = rate429
  const q = makePingQueue({
    now: () => t,
    setTimer: (fn, ms) => { const h = { fn, at: t + ms }; timers.push(h); return h },
    clearTimer: (h) => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1) },
    acquire: async () => { if (refusals > 0) { refusals--; throw Object.assign(new Error('rate'), { retryAfter }) } },
    run: async (job) => { if (rates > 0) { rates--; return { rate: true, retryAfter } } ran.push(job.ids.join(',')) },
    onDrop: (job, why) => dropped.push([job.ids.join(','), why]),
    onBlocked: (s, n) => blocked.push([s, n]),
    concurrency, maxAgeMs,
  })
  const flush = () => new Promise(r => { setImmediate(r) })
  const advance = async (ms) => {
    t += ms
    for (const h of timers.filter(h => h.at <= t)) { timers.splice(timers.indexOf(h), 1); h.fn() }
    for (let i = 0; i < 5; i++) await flush()
  }
  return { q, ran, dropped, blocked, flush, advance, timers }
}

test('a budget refusal parks the ping and sends it when the window reopens', async () => {
  const h = harness({ refuse: 1, retryAfter: 5 })
  h.q.enqueue('s1', ['a', 'b'])
  for (let i = 0; i < 5; i++) await h.flush()
  assert.deepEqual(h.ran, [], 'nothing fetched while refused')
  assert.equal(h.q.size(), 1, 'the ping is queued, not dropped')
  assert.deepEqual(h.blocked, [[5, 1]])
  await h.advance(4000)
  assert.deepEqual(h.ran, [], 'still inside the 5 s window')
  await h.advance(1500)
  assert.deepEqual(h.ran, ['a,b'])
  assert.equal(h.q.size(), 0)
  assert.deepEqual(h.dropped, [])
})

test('a 429 from the fetch re-queues the job and honours Retry-After', async () => {
  const h = harness({ rate429: 1, retryAfter: 3 })
  h.q.enqueue('s1', ['x'])
  for (let i = 0; i < 5; i++) await h.flush()
  assert.deepEqual(h.ran, [])
  assert.equal(h.q.size(), 1)
  await h.advance(3100)
  assert.deepEqual(h.ran, ['x'])
})

test('a backlog drains newest first, ten ids per fetch', async () => {
  const h = harness({ refuse: 1, retryAfter: 1 })
  h.q.enqueue('old', ['o1'])
  for (let i = 0; i < 5; i++) await h.flush()
  h.q.enqueue('new', Array.from({ length: 12 }, (_, i) => `n${i}`))
  await h.advance(1100)
  assert.deepEqual(h.ran[0], 'n0,n1,n2,n3,n4,n5,n6,n7,n8,n9', 'the newest ping first')
  assert.equal(h.ran.length, 3)
  assert.ok(h.ran.includes('o1'))
})

test('jobs older than maxAge are dropped, not fetched', async () => {
  const h = harness({ refuse: 1, retryAfter: 60, maxAgeMs: 30000 })
  h.q.enqueue('s1', ['late'])
  for (let i = 0; i < 5; i++) await h.flush()
  await h.advance(61000)
  assert.deepEqual(h.ran, [])
  assert.deepEqual(h.dropped, [['late', 'stale']])
})

test('stopping a search drops its waiting fetches', async () => {
  const h = harness({ refuse: 1, retryAfter: 2 })
  h.q.enqueue('keep', ['k'])
  for (let i = 0; i < 5; i++) await h.flush()
  h.q.enqueue('gone', ['g'])
  h.q.dropItem('gone')
  await h.advance(2100)
  assert.deepEqual(h.ran, ['k'])
})
