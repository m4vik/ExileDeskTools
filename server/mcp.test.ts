import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn, type ChildProcess} from 'node:child_process';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';

const MCP = fileURLToPath(new URL('./mcp.ts', import.meta.url));
const TOKEN = 'test-token-0123456789abcdefghijklmnop';

/** A port nothing listens on: bind it, read it, close it. */
async function closedPort(): Promise<number> {
  return await new Promise(resolve => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const {port} = server.address() as {port: number};
      server.close(() => resolve(port));
    });
  });
}

function start(args: string[], env: Record<string, string>): {child: ChildProcess; line: Promise<string>} {
  const child = spawn(process.execPath, [MCP, ...args], {env: {...process.env, ...env}, stdio: ['pipe', 'pipe', 'pipe']});
  const line = new Promise<string>((resolve, reject) => {
    let out = '';
    child.stdout!.on('data', chunk => {
      out += chunk;
      const end = out.indexOf('\n');
      if (end >= 0) resolve(out.slice(0, end));
    });
    child.on('exit', code => reject(Error(`exited ${code}`)));
  });
  return {child, line};
}

/** id null = a notification (no id at all). */
const rpc = (method: string, params: Record<string, unknown> = {}, id: number | null = 1) =>
  JSON.stringify({jsonrpc: '2.0', ...(id === null ? {} : {id}), method, params});

test('HTTP mode: health, token-only endpoint, tools, and a friendly error when Trade is down', async t => {
  const tradePort = await closedPort();
  const {child, line} = start(['--http', '0'], {EXILE_DESK_MCP_TOKEN: TOKEN, EXILEDESK_TRADE_URL: `http://127.0.0.1:${tradePort}`});
  t.after(() => child.kill());
  const ready = await line;
  assert.match(ready, /^EXILE_DESK_MCP_LISTENING \d+$/);
  const base = `http://127.0.0.1:${ready.split(' ')[1]}`;
  const post = (path: string, body: string) => fetch(base + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body});

  assert.deepEqual(await (await fetch(base + '/health')).json(), {ok: true});
  assert.equal((await post('/mcp/wrong-token-0123456789abcdefghijklmn', rpc('tools/list'))).status, 404);
  assert.equal((await post('/mcp', rpc('tools/list'))).status, 404);
  assert.equal((await fetch(`${base}/mcp/${TOKEN}`)).status, 405);

  const init = await post(`/mcp/${TOKEN}`, rpc('initialize', {protocolVersion: '2025-03-26', capabilities: {}, clientInfo: {name: 't', version: '1'}}));
  assert.equal(init.status, 200);
  assert.ok(init.headers.get('mcp-session-id'));
  assert.equal((await init.json()).result.protocolVersion, '2025-03-26');
  const odd = await (await post(`/mcp/${TOKEN}`, rpc('initialize', {protocolVersion: '1999-01-01'}))).json();
  assert.equal(odd.result.protocolVersion, '2025-06-18');
  assert.equal((await post(`/mcp/${TOKEN}`, rpc('notifications/initialized', {}, null))).status, 202);

  const tools = (await (await post(`/mcp/${TOKEN}`, rpc('tools/list'))).json()).result.tools as {name: string; annotations?: {readOnlyHint?: boolean}}[];
  const names = tools.map(tool => tool.name);
  assert.deepEqual(new Set(names), new Set([
    'get_guidelines', 'get_template', 'list_zones', 'get_generic_hints', 'get_campaign_gem_sources', 'validate_pack',
    'get_currency_prices', 'get_unique_prices', 'find_trade_entries',
  ]));
  for (const name of ['list_packs', 'get_pack', 'add_pack', 'remove_pack', 'list_saved_searches',
    'short_arbitrage', 'find_arbitrage_loops', 'build_search_import']) {
    const reply = await (await post(`/mcp/${TOKEN}`, rpc('tools/call', {name}))).json();
    assert.equal(reply.error.code, -32602, name);
  }
  assert.equal(tools.find(tool => tool.name === 'get_unique_prices')!.annotations?.readOnlyHint, true);

  const down = (await (await post(`/mcp/${TOKEN}`, rpc('tools/call', {name: 'get_unique_prices', arguments: {}}))).json()).result;
  assert.equal(down.isError, true);
  assert.equal(down.content[0].text, 'The market or trade catalog is unavailable.');

  const batch = await (await post(`/mcp/${TOKEN}`, `[${rpc('ping', {}, 7)},${rpc('notifications/initialized', {}, null)}]`)).json();
  assert.deepEqual(batch, [{jsonrpc: '2.0', id: 7, result: {}}]);
  assert.equal((await post(`/mcp/${TOKEN}`, '{not json')).status, 400);
});

test('HTTP mode refuses a short token', async () => {
  const {child, line} = start(['--http', '0'], {EXILE_DESK_MCP_TOKEN: 'short'});
  line.catch(() => {});   // it never gets ready: that is the point
  const code = await new Promise(resolve => child.on('exit', resolve));
  assert.equal(code, 1);
});

test('stdio mode still answers, including an async market tool before input closes', async () => {
  const tradePort = await closedPort();
  const child = spawn(process.execPath, [MCP], {env: {...process.env, EXILEDESK_TRADE_URL: `http://127.0.0.1:${tradePort}`}});
  let out = '';
  child.stdout.on('data', chunk => (out += chunk));
  child.stdin.end(rpc('initialize', {protocolVersion: '2024-11-05'}) + '\n' + rpc('tools/call', {name: 'market_status', arguments: {}}, 2) + '\n' + rpc('tools/list', {}, 3) + '\n');
  await new Promise(resolve => child.on('exit', resolve));
  const lines = out.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(lines.find(m => m.id === 1).result.protocolVersion, '2024-11-05');
  assert.equal(lines.find(m => m.id === 2).result.isError, true);
  const names = lines.find(m => m.id === 3).result.tools.map((tool: {name: string}) => tool.name);
  assert.ok(names.includes('add_pack'));
  assert.ok(names.includes('list_saved_searches'));
  assert.ok(names.includes('short_arbitrage'));
});
