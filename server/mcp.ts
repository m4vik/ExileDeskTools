/**
 * Exile Desk MCP server: lets an AI client (Codex, ChatGPT, Claude, Cursor…) write guide packs —
 * campaign hints and builds — that Exile Desk loads by itself, and read the market: prices, uniques,
 * arbitrage loops and in-game Short Arbitrage captures (server/mcpTools/market.ts, read only).
 *
 * Transports, no dependencies:
 *   stdio (default): JSON-RPC 2.0, one message per line — Codex, Claude Desktop, Cursor.
 *   --http <port> (or EXILE_DESK_MCP_PORT) with EXILE_DESK_MCP_TOKEN: Streamable HTTP on 127.0.0.1,
 *     POST /mcp/<token>, plain JSON responses. Exile Desk's Settings start it behind a tunnel for ChatGPT.
 * The rules, the
 * validator and the zone list are the app's own (shared/guide/pack.ts, packGuidelines.ts), so a pack this
 * server accepts is a pack the Builds tab accepts.
 *
 * Packs are written to `<packs>/<id>.json`:
 *   --packs-dir <dir>  |  EXILE_DESK_PACKS  |  EXILE_DESK_PROFILE\packs  |  %APPDATA%\work.exiledesk.personal\packs
 * Exile Desk reads that folder (src-tauri/src/guide_packs.rs) when the Builds tab opens or gets focus.
 *
 * Run: node server/mcp.ts            (repo, Node 22.18+ / 23.6+ strips the types itself)
 *      <install>\market-runtime\node.exe <install>\market-runtime\server\mcp.ts   (installed app)
 * Registration: docs/PACK-AUTHORING.md.
 */
import {randomUUID, timingSafeEqual} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {examplePack, formatIssues, fullTemplate, readPack, routeZones} from '../shared/guide/pack.ts';
import {PACK_GUIDELINES, zoneListText} from '../shared/guide/packGuidelines.ts';
import {buildAdvice} from '../shared/guide/buildAdvice.ts';
import {actGemLimits, actLevelSpans, campaignGemSources, campaignGemSourcesText, gemRequirementTable} from '../shared/guide/campaignGemSources.ts';
import type {GenericRoute} from '../shared/guide/schema.ts';
import {marketTools, type AsyncTool} from './mcpTools/market.ts';
import {searchImportTools} from './mcpTools/searchImport.ts';

const VERSION = '1.0.6';
const PROTOCOL = '2025-06-18';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

function packsDir(): string {
  const flag = process.argv.indexOf('--packs-dir');
  if (flag > 0 && process.argv[flag + 1]) return process.argv[flag + 1];
  if (process.env.EXILE_DESK_PACKS) return process.env.EXILE_DESK_PACKS;
  if (process.env.EXILE_DESK_PROFILE) return join(process.env.EXILE_DESK_PROFILE, 'packs');
  const appData = process.env.APPDATA ?? join(homedir(), '.config');
  return join(appData, 'work.exiledesk.personal', 'packs');
}

let route: GenericRoute | null = null;
function loadRoute(): GenericRoute {
  route ??= JSON.parse(readFileSync(new URL('../shared/guideData/genericRoute.json', import.meta.url), 'utf8')) as GenericRoute;
  return route;
}

type ToolResult = {content: {type: 'text'; text: string}[]; isError?: boolean};
const text = (value: unknown, isError = false): ToolResult =>
  ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2)}], ...(isError ? {isError: true} : {})});

/** A pack argument may arrive as an object or as JSON text. */
function packText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value ?? null);
}

const safeId = (id: string) => /^[a-z0-9][a-z0-9._-]{0,63}$/.test(id);

type Tool = {name: string; description: string; inputSchema: Record<string, unknown>; annotations?: Record<string, unknown>; run: (args: Record<string, unknown>) => ToolResult};
const READ_ONLY = {readOnlyHint: true, openWorldHint: false};

const PACK_ARG = {description: 'The pack: a JSON object in the exile-desk-pack/1 format (or its JSON text). A bare exile-desk-build/1 build is accepted and wrapped.'};

/** Progression advice for every build of a valid pack (advisory: the pack is still accepted). */
function packAdvice(result: ReturnType<typeof readPack>) {
  return result.ok ? (result.pack.builds ?? []).flatMap((build, i) => buildAdvice(build, loadRoute(), `$.builds[${i}]`)) : [];
}

const tools: Tool[] = [
  {
    name: 'get_guidelines',
    annotations: READ_ONLY,
    description: 'Read this first. Includes the source audit for every Mobalytics variant and PoB set, primary-build fidelity, gem link transitions, the pack format, zones and guaranteed campaign rewards.',
    inputSchema: {type: 'object', properties: {}},
    run: () => text(`${PACK_GUIDELINES}\n## Zone list (route ${loadRoute().patch})\n${zoneListText(loadRoute())}\n\n## Guaranteed campaign gem sources (route ${loadRoute().patch})\n${campaignGemSourcesText(loadRoute())}\n`),
  },
  {
    name: 'get_campaign_gem_sources',
    annotations: READ_ONLY,
    description: 'Guaranteed Uncut Gem sources of the campaign (quest rewards, bosses, fixed chests) per act and zone with gem kind and level, plus per-act limits: area levels, highest usable skill gem level and support tier, the gem level → character level table, and the character level span of each act (to map a guide\'s level-range or "~Lvl" tabs to acts). Use it to build CURRENT LINKS from guaranteed pickups only and to order the gem priorities. A gemPlan action whose zone (or rewardZone) is a source zone with the same kind and level is shown on that route reward as "→ gem" in the overlays.',
    inputSchema: {type: 'object', properties: {act: {type: 'string', description: 'act1…act6; every act when left out'}}},
    run: args => {
      const act = typeof args.act === 'string' ? args.act : '';
      return text({
        gemLevelToCharacterLevel: gemRequirementTable(),
        characterLevelByAct: actLevelSpans(loadRoute()).filter(l => !act || l.act === act),
        limits: actGemLimits(loadRoute()).filter(l => !act || l.act === act),
        sources: campaignGemSources(loadRoute()).filter(s => !act || s.act === act),
        note: 'Optional sources are guaranteed once the side content is done. A source without a level gives the act\'s usual tier. Random drops are extra: plan them in gemPlan.drops, not in CURRENT LINKS. The class\'s starting skill and the Bloated Miller gem come before Renly.',
      });
    },
  },
  {
    name: 'get_template',
    annotations: READ_ONLY,
    description: 'An example pack. kind "example" (default): small pack with generic additions and one build. kind "full": every zone of the built-in route as editable "replace" patches plus the example build (large).',
    inputSchema: {type: 'object', properties: {kind: {type: 'string', enum: ['example', 'full']}}},
    run: args => text(args.kind === 'full' ? fullTemplate(loadRoute()) : examplePack(loadRoute().patch)),
  },
  {
    name: 'list_zones',
    annotations: READ_ONLY,
    description: 'Acts and zones of the campaign route in order: act id, English zone name as Client.txt writes it, area id, how many visits. Use these names in "zone" fields.',
    inputSchema: {type: 'object', properties: {}},
    run: () => text(routeZones(loadRoute())),
  },
  {
    name: 'get_generic_hints',
    annotations: READ_ONLY,
    description: 'The built-in generic hints (steps, cues, rewards) for an act or a zone, so a pack does not repeat them.',
    inputSchema: {type: 'object', properties: {act: {type: 'string', description: 'act1…act6'}, zone: {type: 'string', description: 'English zone name (substring match)'}}},
    run: args => {
      const act = typeof args.act === 'string' ? args.act : '';
      const zone = typeof args.zone === 'string' ? args.zone.toLowerCase() : '';
      if (!act && !zone) return text('Give "act" or "zone".', true);
      const out = loadRoute().acts.filter(a => !act || a.id === act).flatMap(a => a.zones
        .filter(z => !zone || z.zone.toLowerCase().includes(zone))
        .map(z => ({act: a.id, zone: z.zone, areaId: z.areaId, steps: z.steps, cues: z.cues, rewards: z.rewards})));
      return out.length ? text(out) : text('No zone matches. Call list_zones for the names.', true);
    },
  },
  {
    name: 'validate_pack',
    annotations: READ_ONLY,
    description: 'Checks a pack exactly as Exile Desk will. Returns errors (must fix: the pack is refused), warnings (unknown zones, long lines…) and advice (gaps in the gem progression and vendor checks: missing support or skill priorities, target links without a source, gem levels an act cannot give yet), each with the JSON path. Fix the advice unless the source build deliberately differs.',
    inputSchema: {type: 'object', properties: {pack: PACK_ARG}, required: ['pack']},
    run: args => {
      const result = readPack(packText(args.pack), undefined, {route: loadRoute()});
      return text({
        ok: result.ok,
        errors: result.ok ? [] : result.errors,
        warnings: result.warnings,
        advice: packAdvice(result),
        ...(result.ok ? {summary: {id: result.pack.id, name: result.pack.name, builds: result.pack.builds?.map(b => b.name) ?? [], genericZones: result.pack.generic?.zones.length ?? 0, routes: result.pack.routes?.map(r => r.name) ?? []}} : {}),
      }, !result.ok);
    },
  },
  {
    name: 'add_pack',
    description: 'Validates the pack and saves it to Exile Desk\'s packs folder as <id>.json. Exile Desk loads it when the Builds tab opens or gets focus. Refuses invalid packs; set overwrite to replace a pack with the same id.',
    inputSchema: {type: 'object', properties: {pack: PACK_ARG, overwrite: {type: 'boolean'}}, required: ['pack']},
    run: args => {
      const raw = packText(args.pack);
      const result = readPack(raw, undefined, {route: loadRoute()});
      if (!result.ok) return text(`Not saved. Fix these and call add_pack again:\n${formatIssues(result.errors, 40)}`, true);
      // Save what was sent when it is already a pack (keeps the author's field order); a wrapped build is saved as the pack.
      let original: unknown;
      try {original = JSON.parse(raw);} catch {original = null;}
      const toSave = original && typeof original === 'object' && (original as {format?: unknown}).format === 'exile-desk-pack/1'
        ? {...(original as object), id: result.pack.id} : {...result.pack, builds: result.pack.builds?.map(({origin: _o, pack: _p, ...b}) => ({...b, id: b.id.replace(/^import:/, '')}))};
      const dir = packsDir();
      mkdirSync(dir, {recursive: true});
      const file = join(dir, `${result.pack.id}.json`);
      if (existsSync(file) && args.overwrite !== true) return text(`A pack "${result.pack.id}" already exists (${file}). Call again with overwrite: true to replace it, or change "id".`, true);
      const temp = file + '.tmp';
      writeFileSync(temp, JSON.stringify(toSave, null, 2) + '\n', 'utf8');
      renameSync(temp, file);
      const warn = result.warnings.length ? `\nWarnings:\n${formatIssues(result.warnings, 30)}` : '';
      const advice = packAdvice(result);
      const tips = advice.length ? `\nProgression advice (fix it and save again with overwrite: true, unless the source build deliberately differs):\n${formatIssues(advice, 30)}` : '';
      return text(`Saved ${file}.\nIn Exile Desk: open the Builds tab (it loads the folder), pick the build with "Use".${warn}${tips}`);
    },
  },
  {
    name: 'list_packs',
    annotations: READ_ONLY,
    description: 'Packs in Exile Desk\'s packs folder: id, name, builds, generic zone count, and whether each file is valid.',
    inputSchema: {type: 'object', properties: {}},
    run: () => {
      const dir = packsDir();
      if (!existsSync(dir)) return text({dir, packs: []});
      const packs = readdirSync(dir).filter(name => name.toLowerCase().endsWith('.json')).map(name => {
        const result = readPack(readFileSync(join(dir, name), 'utf8'), name);
        return result.ok
          ? {file: name, id: result.pack.id, name: result.pack.name, builds: result.pack.builds?.map(b => b.name) ?? [], genericZones: result.pack.generic?.zones.length ?? 0, routes: result.pack.routes?.map(r => r.name) ?? []}
          : {file: name, invalid: formatIssues(result.errors, 5)};
      });
      return text({dir, packs});
    },
  },
  {
    name: 'get_pack',
    annotations: READ_ONLY,
    description: 'The JSON of a pack in the packs folder, to edit it and save it again with add_pack (overwrite: true).',
    inputSchema: {type: 'object', properties: {id: {type: 'string'}}, required: ['id']},
    run: args => {
      const id = String(args.id ?? '');
      const file = join(packsDir(), `${id}.json`);
      if (!safeId(id) || !existsSync(file)) return text(`No pack "${id}". Call list_packs.`, true);
      return text(readFileSync(file, 'utf8'));
    },
  },
  {
    name: 'remove_pack',
    description: 'Deletes a pack file from the packs folder by id. Only when the user asked for it.',
    inputSchema: {type: 'object', properties: {id: {type: 'string'}}, required: ['id']},
    run: args => {
      const id = String(args.id ?? '');
      const file = join(packsDir(), `${id}.json`);
      if (!safeId(id) || !existsSync(file)) return text(`No pack "${id}".`, true);
      rmSync(file);
      return text(`Removed ${file}.`);
    },
  },
];

type Request = {jsonrpc: '2.0'; id?: number | string | null; method: string; params?: Record<string, unknown>};
const allTools: (Tool | AsyncTool)[] = [...tools, ...marketTools, ...searchImportTools];
const httpToolNames = new Set([
  'get_guidelines', 'get_template', 'list_zones', 'get_generic_hints', 'get_campaign_gem_sources', 'validate_pack',
  'get_currency_prices', 'get_unique_prices', 'find_trade_entries',
]);
const httpTools = allTools.filter(tool => httpToolNames.has(tool.name));

/** One JSON-RPC message → its response (null for a notification). Pack tools answer at once; market tools return a promise. */
export function handle(message: Request, remote = false): unknown {
  const availableTools = remote ? httpTools : allTools;
  const reply = (result: unknown) => ({jsonrpc: '2.0', id: message.id, result});
  const fail = (code: number, msg: string) => ({jsonrpc: '2.0', id: message.id ?? null, error: {code, message: msg}});
  switch (message.method) {
    case 'initialize':
      return reply({
        protocolVersion: PROTOCOLS.includes(String(message.params?.protocolVersion)) ? message.params!.protocolVersion : PROTOCOL,
        capabilities: {tools: {listChanged: false}},
        serverInfo: {name: 'exile-desk', version: VERSION},
        instructions: remote
          ? 'Exile Desk for Path of Exile 2. Use get_guidelines and validate_pack to prepare a guide for manual import into Exile Desk. Price and item or stat lookups use public market data.'
          : 'Exile Desk for Path of Exile 2. Use get_guidelines, validate_pack and add_pack for builds and campaign hints. Use tools/list for the available market, arbitrage and Live Search tools.',
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({tools: availableTools.map(({name, description, inputSchema, annotations}) => ({name, description, inputSchema, ...(annotations ? {annotations} : {})}))});
    case 'tools/call': {
      const tool = availableTools.find(t => t.name === message.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${String(message.params?.name)}`);
      const args = (message.params?.arguments as Record<string, unknown>) ?? {};
      if ('runAsync' in tool) return tool.runAsync(args).then(
        result => reply(remote && result.isError ? text('The market or trade catalog is unavailable.', true) : result),
        error => reply(text(remote ? 'The tool could not complete its request.' : `Failed: ${error instanceof Error ? error.message : String(error)}`, true)),
      );
      try {
        return reply(tool.run(args));
      } catch (error) {
        return reply(text(remote ? 'The tool could not complete its request.' : `Failed: ${error instanceof Error ? error.message : String(error)}`, true));
      }
    }
    default:
      if (message.id === undefined || message.id === null) return null;   // notifications (initialized, cancelled…)
      return fail(-32601, `Method not found: ${message.method}`);
  }
}

function serve() {
  const lines = createInterface({input: process.stdin});
  lines.on('line', line => {
    if (!line.trim()) return;
    let message: Request;
    try {
      message = JSON.parse(line) as Request;
    } catch {
      process.stdout.write(JSON.stringify({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}}) + '\n');
      return;
    }
    const done = Promise.resolve(handle(message)).then(response => {
      if (response) process.stdout.write(JSON.stringify(response) + '\n');
    });
    pending.add(done);
    void done.finally(() => pending.delete(done));
  });
  // Input closed: answer what is still running (market tools are async), then exit.
  lines.on('close', () => void Promise.allSettled([...pending]).then(() => process.exit(0)));
  process.stderr.write(`exile-desk MCP ${VERSION}: packs folder ${packsDir()}\n`);
}
const pending = new Set<Promise<void>>();

// ---- Streamable HTTP (for ChatGPT through the tunnel Exile Desk starts) ----------------------------
const BODY_LIMIT = 1 << 20;

/** One POST body: a message or a batch → the JSON to send back, or null when it held only notifications. */
export async function handleBody(body: unknown): Promise<unknown> {
  const one = async (message: unknown) => {
    if (!message || typeof message !== 'object' || (message as Request).jsonrpc !== '2.0' || typeof (message as Request).method !== 'string') {
      return {jsonrpc: '2.0', id: (message as Request)?.id ?? null, error: {code: -32600, message: 'Invalid Request'}};
    }
    return await Promise.resolve(handle(message as Request, true));
  };
  if (Array.isArray(body)) {
    if (!body.length) return {jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Invalid Request'}};
    const out = (await Promise.all(body.map(one))).filter(Boolean);
    return out.length ? out : null;
  }
  return await one(body);
}

export function serveHttp(port: number, token: string) {
  const expected = Buffer.from(`/mcp/${token}`);
  const server = createServer((req, res) => {
    const path = (req.url ?? '').split('?')[0];
    const send = (status: number, body?: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, body === undefined ? headers : {'Content-Type': 'application/json', ...headers});
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    if (path === '/health' && req.method === 'GET') return send(200, {ok: true});
    const actual = Buffer.from(path);
    // The token is the only key: any other path is "not found", never "wrong key".
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return send(404, {error: 'Not found'});
    if (req.method !== 'POST') return send(405, {error: 'Use POST'}, {Allow: 'POST'});
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        send(413, {jsonrpc: '2.0', id: null, error: {code: -32600, message: 'Request too large'}});
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => {
      if (res.headersSent) return;
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return send(400, {jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}});
      }
      // Stateless: any session id is accepted; initialize hands out a fresh one.
      const initializing = (Array.isArray(body) ? body : [body]).some(m => (m as Request)?.method === 'initialize');
      const session: Record<string, string> = initializing ? {'Mcp-Session-Id': randomUUID()} : {};
      handleBody(body).then(
        out => (out === null ? send(202, undefined, session) : send(200, out, session)),
        () => send(500, {jsonrpc: '2.0', id: null, error: {code: -32603, message: 'Internal error'}}),
      );
    });
  });
  server.listen(port, '127.0.0.1', () => {
    const address = server.address();
    process.stdout.write(`EXILE_DESK_MCP_LISTENING ${typeof address === 'object' && address ? address.port : port}\n`);
  });
  return server;
}

function httpPort(): number | null {
  const flag = process.argv.indexOf('--http');
  const raw = flag > 0 ? process.argv[flag + 1] : process.env.EXILE_DESK_MCP_PORT;
  if (raw === undefined) return null;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    process.stderr.write(`exile-desk MCP: bad port "${raw}"\n`);
    process.exit(1);
  }
  return port;
}

// Started as a program (not imported by a test).
if (/[\\/]mcp\.ts$/.test(process.argv[1] ?? '')) {
  const port = httpPort();
  if (port === null) serve();
  else {
    const token = process.env.EXILE_DESK_MCP_TOKEN ?? '';
    if (token.length < 32 || !/^[A-Za-z0-9_-]+$/.test(token)) {
      process.stderr.write('exile-desk MCP: EXILE_DESK_MCP_TOKEN must be at least 32 letters, digits, "-" or "_"\n');
      process.exit(1);
    }
    serveHttp(port, token);
  }
}
