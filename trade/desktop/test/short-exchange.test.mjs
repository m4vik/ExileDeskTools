import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { shortExchangeBooks } from '../src/short-exchange.js'

test('Trade reads the capture key from the active profile while Vaal Street is writing WAL', t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'exile-short-test-'))
  const file = path.join(profile, 'desk.sqlite')
  const db = new DatabaseSync(file)
  t.after(() => { db.close(); fs.unlinkSync(file); fs.rmdirSync(profile) })
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE kv(k TEXT PRIMARY KEY, v TEXT)')
  const put = db.prepare('INSERT OR REPLACE INTO kv VALUES (?, ?)')
  put.run('other-setting', JSON.stringify(['private']))
  assert.deepEqual(shortExchangeBooks(profile), [])
  const observation = [{league:'Standard', from:'Exalted Orb', to:'Divine Orb', at:1, levels:[{pay:55, receive:1, stock:12}]}]
  put.run('short-exchange-books-v1', JSON.stringify(observation))
  assert.deepEqual(shortExchangeBooks(profile), observation)
  put.run('short-exchange-books-v1', ' '.repeat(524289))
  assert.deepEqual(shortExchangeBooks(profile), [])
})
