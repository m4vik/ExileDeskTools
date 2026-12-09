// The live-search fetch queue. A ping is a handful of listing ids; turning them into listings costs a
// budgeted /fetch call. When the budget (or the site, with a 429) says "not now", the ids used to be
// dropped — the ping was lost. Now they wait here and go out as soon as the window reopens.
//
// Rules:
//  - newest first: a sniping ping is worth most the moment it lands, so a backlog drains newest → oldest;
//  - a job older than maxAgeMs is dropped (its listing is almost surely gone and its token near expiry);
//  - a rate refusal blocks the whole queue for retryAfter seconds (the budget is account-wide);
//  - at most `concurrency` fetches in flight.
// Pure of Electron and the network: `run(job)` and `acquire()` are injected, so tests drive it with fakes.
'use strict'

/**
 * @typedef {{ itemId: string, ids: string[], at: number }} Job
 * @typedef {{ rate?: boolean, retryAfter?: number }} RunResult
 * @param {{
 *   acquire: () => Promise<unknown>,          // throws { retryAfter } when the budget refuses
 *   run: (job: Job) => Promise<RunResult|void>, // { rate: true, retryAfter } on a 429
 *   now?: () => number,
 *   setTimer?: (fn: () => void, ms: number) => any,
 *   clearTimer?: (t: any) => void,
 *   maxAgeMs?: number, concurrency?: number, maxJobs?: number,
 *   onDrop?: (job: Job, why: string) => void,
 *   onBlocked?: (retryAfterS: number, queued: number) => void,
 * }} deps
 */
function makePingQueue(deps) {
  const now = deps.now || Date.now
  const setTimer = deps.setTimer || setTimeout
  const clearTimer = deps.clearTimer || clearTimeout
  const maxAgeMs = deps.maxAgeMs ?? 120000
  const concurrency = Math.max(1, deps.concurrency ?? 2)
  const maxJobs = deps.maxJobs ?? 200
  const onDrop = deps.onDrop || (() => {})
  const onBlocked = deps.onBlocked || (() => {})

  /** @type {Job[]} */
  let jobs = []            // newest at the END (pop = newest)
  let inFlight = 0
  let blockedUntil = 0
  let timer = null

  const block = (retryAfterS) => {
    const s = Math.max(1, Number(retryAfterS) || 1)
    blockedUntil = Math.max(blockedUntil, now() + s * 1000)
    onBlocked(s, jobs.length)
    schedule(blockedUntil - now())
  }
  const schedule = (ms) => {
    if (timer) return
    timer = setTimer(() => { timer = null; pump() }, Math.max(0, ms))
  }
  const expire = () => {
    const cutoff = now() - maxAgeMs
    const keep = []
    for (const j of jobs) { if (j.at < cutoff) onDrop(j, 'stale'); else keep.push(j) }
    jobs = keep
  }

  async function runOne(job) {
    inFlight++
    try {
      try { await deps.acquire() } catch (e) {
        jobs.push(job)   // back on top: it is still the newest
        block(e && e.retryAfter)
        return
      }
      let r
      try { r = await deps.run(job) } catch { onDrop(job, 'error'); return }
      if (r && r.rate) { jobs.push(job); block(r.retryAfter) }
    } finally {
      inFlight--
      pump()
    }
  }

  function pump() {
    expire()
    if (now() < blockedUntil) {
      if (jobs.length) schedule(blockedUntil - now())
      return
    }
    while (inFlight < concurrency && jobs.length && now() >= blockedUntil) runOne(jobs.pop())
  }

  function enqueue(itemId, ids, chunk = 10) {
    const at = now()
    // Push the ping's LAST chunk first, so its first chunk ends up on top (popped first).
    const chunks = []
    for (let i = 0; i < ids.length; i += chunk) chunks.push({ itemId, ids: ids.slice(i, i + chunk), at })
    for (let i = chunks.length - 1; i >= 0; i--) jobs.push(chunks[i])
    while (jobs.length > maxJobs) onDrop(/** @type {Job} */ (jobs.shift()), 'overflow')
    pump()
  }

  // A stopped search's waiting fetches are pointless.
  function dropItem(itemId) { jobs = jobs.filter(j => j.itemId !== itemId) }
  function clear() { jobs = []; if (timer) { clearTimer(timer); timer = null } blockedUntil = 0 }
  const size = () => jobs.length
  const blocked = () => Math.max(0, blockedUntil - now())

  return { enqueue, dropItem, clear, size, blocked, pump }
}

module.exports = { makePingQueue }
