// Live search by folder: the chip counts, the arm/disarm plan under the 20-search cap with
// "Replace others", inherited folder alerts, and the store's one-mutation setArmed/disarmAll.
import test from 'node:test'
import assert from 'node:assert/strict'

globalThis.window = undefined
globalThis.fetch = async () => ({ ok: true, json: async () => ({}) })
const F = await import('../src/lib/folderLive.js')
const N = await import('../src/lib/notifications.js')
const { useStatus } = await import('../src/lib/statusStore.js')

const s = (id, extra = {}) => ({ id, kind: 'search', name: id, slug: `slug-${id}`, armed: false, ...extra })
const folder = (id, children, extra = {}) => ({ id, kind: 'folder', name: id, children, ...extra })

test('folder chip counts live / total across sub-folders', () => {
  const f = folder('f', [s('a', { armed: true }), folder('sub', [s('b'), s('c', { slug: '' })])])
  assert.deepEqual(F.folderCounts(f), { live: 1, total: 3, runnable: 2 })
})

test('a folder with anything live is stopped whole; otherwise every runnable search is armed', () => {
  const tree = [folder('f', [s('a', { armed: true }), folder('sub', [s('b', { armed: true }), s('c')])])]
  const p = F.planFolderToggle(tree, 'f', 20)
  assert.equal(p.action, 'disarm')
  assert.deepEqual(p.disarm.sort(), ['a', 'b'])
  const off = [folder('f', [s('a'), folder('sub', [s('b'), s('c', { slug: '' })])])]
  const q = F.planFolderToggle(off, 'f', 20)
  assert.equal(q.action, 'arm'); assert.deepEqual(q.arm, ['a', 'b']); assert.equal(q.over, 0); assert.equal(q.noSlug, 1)
  assert.equal(F.planFolderToggle([folder('e', [s('x', { slug: '' })])], 'e').action, 'none')
})

test('over the cap: arm what fits, offer to replace live searches elsewhere', () => {
  const outside = Array.from({ length: 18 }, (_, i) => s(`o${i}`, { armed: true }))
  const tree = [folder('other', outside), folder('f', [s('a'), s('b'), s('c'), s('d')])]
  const p = F.planFolderToggle(tree, 'f', 20)
  assert.equal(p.action, 'arm')
  assert.deepEqual(p.arm, ['a', 'b'])
  assert.equal(p.over, 2)
  assert.deepEqual(p.replace, ['o0', 'o1'])
  assert.deepEqual(p.rest, ['c', 'd'])
  // After arming a+b, "Replace others" re-plans from the new tree: the rest of the folder, two replaced.
  const after = [folder('other', outside), folder('f', [s('a', { armed: true }), s('b', { armed: true }), s('c'), s('d')])]
  const r = F.planFolderArm(after, 'f', 20)
  assert.deepEqual(r.arm, []); assert.deepEqual(r.rest, ['c', 'd']); assert.deepEqual(r.replace, ['o0', 'o1'])
})

test('a folder bigger than the cap still never exceeds it', () => {
  const big = Array.from({ length: 25 }, (_, i) => s(`b${i}`))
  const p = F.planFolderToggle([folder('f', big)], 'f', 20)
  assert.equal(p.arm.length, 20); assert.equal(p.over, 5); assert.deepEqual(p.replace, [])
})

test('searches inherit tone / mute / os from the nearest folder that sets them', () => {
  const tree = [folder('top', [folder('mid', [s('x'), s('y', { alert: { tone: 'bell' } })], { alert: { mute: true } })], { alert: { tone: 'pop', os: true } })]
  assert.deepEqual(F.alertFor(tree, 'x'), { mute: true, tone: 'pop', os: true })
  assert.deepEqual(F.alertFor(tree, 'y'), { tone: 'bell', mute: true, os: true })
  assert.deepEqual(F.alertFor(tree, 'nope'), {})
  assert.equal(F.folderOf(tree, 'x').id, 'mid')
  assert.deepEqual(F.folderLook([folder('p', [folder('c', [])], { icon: 'gem', color: 'red' })], 'c'), { icon: 'gem', color: 'red' })
})

test('playAlert honours the folder tone and mute', () => {
  const calls = []
  N.setChannels({ sound: (v, tone) => calls.push(tone), os: () => {} })
  useStatus.setState({ settings: null })
  assert.equal(N.playAlert('live', { tone: 'bell' }), true)
  assert.equal(N.playAlert('live', { mute: true }), false)
  assert.equal(N.playAlert('live', null), true)
  assert.deepEqual(calls, ['bell', 'soft1'])
  // notify(sound: false) skips the sound (it already played on the raw ping); folder os:true forces OS on.
  const os = []
  N.setChannels({ sound: () => calls.push('again'), os: (t) => os.push(t) })
  N.notify('live', { title: 'T', sound: false, alert: { os: true } })
  assert.deepEqual(calls, ['bell', 'soft1']); assert.deepEqual(os, ['T'])
})

test('setArmed arms and disarms in one mutation; disarmAll stops everything', async () => {
  const { useWorkspace } = await import('../src/lib/workspaceStore.js')
  useWorkspace.setState({ loaded: true, loadError: null, tree: [folder('f', [s('a', { armed: true }), s('b'), s('c', { slug: '' })])] })
  const r = useWorkspace.getState().setArmed(['b', 'c'], ['a'])
  assert.deepEqual(r, { armed: 1, disarmed: 1 }, 'c has no slug and stays off')
  const armed = F.armedIds(useWorkspace.getState().tree)
  assert.deepEqual(armed, ['b'])
  assert.equal(useWorkspace.getState().disarmAll(), 1)
  assert.deepEqual(F.armedIds(useWorkspace.getState().tree), [])
})
