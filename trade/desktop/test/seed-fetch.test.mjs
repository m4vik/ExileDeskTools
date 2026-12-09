import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, mkdirSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DESKTOP = new URL('..', import.meta.url).pathname
const build = readFileSync(new URL('../../Build-Exe.cmd', import.meta.url), 'utf8')

// A sandbox copy of fetch-seed.sh with a fake `gh` whose Nth call writes what `answers[N]` says.
function sandbox(answers) {
  const dir = mkdtempSync(join(tmpdir(), 'seedfetch-'))
  cpSync(join(DESKTOP, 'fetch-seed.sh'), join(dir, 'fetch-seed.sh'))
  const bin = join(dir, 'bin'); mkdirSync(bin)
  const gz = execFileSync('bash', ['-c', 'head -c 200000 /dev/urandom | gzip | base64'], { maxBuffer: 1 << 24 }).toString().replace(/\n/g, '')
  writeFileSync(join(dir, 'answers.json'), JSON.stringify(answers))
  writeFileSync(join(dir, 'gz.b64'), gz)
  writeFileSync(join(bin, 'gh'), `#!/bin/bash
# fake gh release download ... --dir <d>
n=$(cat "${dir}/calls" 2>/dev/null || echo 0); echo $((n+1)) > "${dir}/calls"
while [ $# -gt 0 ]; do [ "$1" = "--dir" ] && d="$2"; shift; done
a=$(node -e "const a=require('${dir}/answers.json'); console.log(a[Math.min(${'$'}n, a.length-1)])")
mkdir -p "$d"; rm -f "$d"/market-seed.sqlite.gz*
case "$a" in
  both) base64 -d < "${dir}/gz.b64" > "$d/market-seed.sqlite.gz"; echo 1791073354 > "$d/market-seed.sqlite.gz.version" ;;
  version-only) echo 1791073354 > "$d/market-seed.sqlite.gz.version" ;;
  corrupt) echo "not gzip" > "$d/market-seed.sqlite.gz"; echo 1791073354 > "$d/market-seed.sqlite.gz.version" ;;
  fail) echo "no assets match" >&2; exit 1 ;;
esac
exit 0
`)
  chmodSync(join(bin, 'gh'), 0o755)
  const run = () => spawnSync('bash', [join(dir, 'fetch-seed.sh')], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FETCH_SEED_WAIT_S: '0' }, encoding: 'utf8' })
  const calls = () => Number(readFileSync(join(dir, 'calls'), 'utf8'))
  return { run, calls }
}

test('a fetch during the cron replace window waits for the snapshot, then succeeds', () => {
  const s = sandbox(['version-only', 'version-only', 'both'])
  const r = s.run()
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.equal(s.calls(), 3, 'retried until the snapshot itself arrived')
  assert.match(r.stdout, /^seed ready \(/m)
})

test('a corrupt snapshot is fetched again', () => {
  const s = sandbox(['corrupt', 'both'])
  assert.equal(s.run().status, 0)
  assert.equal(s.calls(), 2)
})

test('a transient gh download failure retries and succeeds once the snapshot arrives', () => {
  const s = sandbox(['fail', 'both'])
  const r = s.run()
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.equal(s.calls(), 2)
  assert.match(r.stdout, /^seed ready \(/m)
})

test('a snapshot that never arrives fails the build instead of shipping seedless', () => {
  const s = sandbox(['version-only'])
  const r = s.run()
  assert.notEqual(r.status, 0)
  assert.doesNotMatch(r.stdout, /^seed ready \(/m)
  assert.ok(s.calls() > 1, 'it retried before giving up')
})

test('persistent gh download failure fails the build after retrying', () => {
  const s = sandbox(['fail'])
  const r = s.run()
  assert.notEqual(r.status, 0)
  assert.doesNotMatch(r.stdout, /^seed ready \(/m)
  assert.equal(s.calls(), 10)
})

test('Windows packages with an optional seed and never publishes from the build command', () => {
  assert.match(build, /if not exist market-seed mkdir market-seed/i)
  assert.doesNotMatch(build, /gh release download/)
  const packagingCommands = build.split(/\r?\n/).filter(line => /call npx electron-builder/.test(line))
  assert.ok(packagingCommands.length > 0)
  assert.ok(packagingCommands.every(line => line.includes('--publish never')))
})
