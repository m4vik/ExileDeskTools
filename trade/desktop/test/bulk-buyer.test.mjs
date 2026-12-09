import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { makeBulkBuyer, extensionDir } = require('../src/bulk-buyer.js')
const appRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const fakeSession = () => {
  const calls = []
  return {
    calls,
    extensions: {
      loadExtension: async (dir) => { calls.push(['load', dir]); return { id: 'ext1', name: 'PoE Bulk Buyer', version: '0.8.0' } },
      removeExtension: (id) => { calls.push(['remove', id]) },
    },
  }
}

test('the vendored extension is found beside src/ in a dev launch', () => {
  const dir = extensionDir({ resourcesPath: path.join(appRoot, 'nope'), appRoot })
  assert.equal(dir, path.join(appRoot, 'extensions', 'bulk-buyer'))
  const manifest = require(path.join(dir, 'manifest.json'))
  assert.equal(manifest.name, 'PoE Bulk Buyer')
  assert.ok(manifest.content_scripts.some(cs => cs.matches.some(m => m.includes('/trade2'))), 'covers trade2')
})

test('turning it on loads once, off unloads, and each real change reloads trade pages', async () => {
  const ses = fakeSession()
  let reloads = 0
  const bb = makeBulkBuyer({ session: ses, dir: 'X', onChange: () => { reloads++ } })
  assert.equal(await bb.set(true), true)
  assert.equal(await bb.set(true), true)   // already on: no second load, no reload
  assert.equal(await bb.set(false), false)
  assert.equal(await bb.set(false), false)
  assert.deepEqual(ses.calls, [['load', 'X'], ['remove', 'ext1']])
  assert.equal(reloads, 2)
})

test('a fast double toggle is serialised', async () => {
  const ses = fakeSession()
  const bb = makeBulkBuyer({ session: ses, dir: 'X' })
  await Promise.all([bb.set(true), bb.set(true), bb.set(false), bb.set(true)])
  assert.deepEqual(ses.calls.map(c => c[0]), ['load', 'remove', 'load'])
  assert.equal(bb.loaded(), true)
})

test('a failed load leaves it off instead of throwing', async () => {
  const bb = makeBulkBuyer({ session: { extensions: { loadExtension: async () => { throw new Error('bad manifest') } } }, dir: 'X' })
  assert.equal(await bb.set(true), false)
  assert.equal(bb.loaded(), false)
})

test('no extension on disk: unavailable and never loads', async () => {
  const ses = fakeSession()
  const bb = makeBulkBuyer({ session: ses, dir: null })
  assert.equal(bb.available(), false)
  assert.equal(await bb.set(true), false)
  assert.deepEqual(ses.calls, [])
})
