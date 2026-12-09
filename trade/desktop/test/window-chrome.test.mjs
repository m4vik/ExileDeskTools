import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { closeAction, WM_DOCK_STATE, DOCK_RELEASE } = require('../src/window-chrome.js')

test('unpinned from Exile Desk: close goes back to the host', () => {
  assert.equal(closeAction({ hosted: true, docked: false, quitting: false, hostAlive: true }), 'return')
})
test('standalone Trade closes normally', () => {
  assert.equal(closeAction({ hosted: false, docked: false, quitting: false, hostAlive: true }), 'close')
})
test('quitting (Exile Desk released us, or the app quits) really closes', () => {
  assert.equal(closeAction({ hosted: true, docked: false, quitting: true, hostAlive: true }), 'close')
})
test('host gone (Exile Desk crashed): close quits instead of hiding forever', () => {
  assert.equal(closeAction({ hosted: true, docked: false, quitting: false, hostAlive: false }), 'close')
})
test('message ids match trade_app.rs', () => {
  assert.equal(WM_DOCK_STATE, 0x82D1)
  assert.equal(DOCK_RELEASE, 2)
})

test('host pid comes from --exiledesk-host, not the parent process', async () => {
  const { hostPidFromArgs } = require('../src/window-chrome.js')
  assert.equal(hostPidFromArgs(['electron', '.', '--exiledesk-embedded', '--exiledesk-host=4321']), 4321)
  assert.equal(hostPidFromArgs(['electron', '.', '--exiledesk-embedded']), 0)
  assert.equal(hostPidFromArgs(['electron', '.', '--exiledesk-host=abc']), 0)
})
test('shown-on-page message is distinct from the dock messages', async () => {
  const { DOCK_SHOWN, DOCK_RELEASE } = require('../src/window-chrome.js')
  assert.equal(DOCK_SHOWN, 3)
  assert.notEqual(DOCK_SHOWN, DOCK_RELEASE)
})
