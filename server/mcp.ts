/**
 * Exile Desk MCP server: lets an AI client (Claude Desktop, Claude Code, Cursor…) write guide packs —
 * campaign hints and builds — that Exile Desk loads by itself.
 *
 * stdio, JSON-RPC 2.0, one message per line (the MCP stdio transport); no dependencies. The rules, the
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
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {examplePack, formatIssues, fullTemplate, readPack, routeZones} from '../shared/guide/pack.ts';
import {PACK_GUIDELINES, zoneListText} from '../shared/guide/packGuidelines.ts';
import type {GenericRoute} from '../shared/guide/schema.ts';

const VERSION = '1.0.0';
const PROTOCOL = '2025-06-18';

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

type Tool = {name: string; description: string; inputSchema: Record<string, unknown>; run: (args: Record<string, unknown>) => ToolResult};

const PACK_ARG = {description: 'The pack: a JSON object in the exile-desk-pack/1 format (or its JSON text). A bare exile-desk-build/1 build is accepted and wrapped.'};

const tools: Tool[] = [
  {
    name: 'get_guidelines',
    description: 'Read this first. The rules for writing an Exile Desk guide pack (campaign hints + builds), the file format, and the zone list.',
    inputSchema: {type: 'object', properties: {}},
    run: () => text(`${PACK_GUIDELINES}\n## Zone list (route ${loadRoute().patch})\n${zoneListText(loadRoute())}\n`),
  },
  {
    name: 'get_template',
    description: 'An example pack. kind "example" (default): small pack with generic additions and one build. kind "full": every zone of the built-in route as editable "replace" patches plus the example build (large).',
    inputSchema: {type: 'object', properties: {kind: {type: 'string', enum: ['example', 'full']}}},
    run: args => text(args.kind === 'full' ? fullTemplate(loadRoute()) : examplePack(loadRoute().patch)),
  },
  {
    name: 'list_zones',
    description: 'Acts and zones of the campaign route in order: act id, English zone name as Client.txt writes it, area id, how many visits. Use these names in "zone" fields.',
    inputSchema: {type: 'object', properties: {}},
    run: () => text(routeZones(loadRoute())),
  },
  {
    name: 'get_generic_hints',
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
    description: 'Checks a pack exactly as Exile Desk will. Returns errors (must fix: the pack is refused) and warnings (unknown zones, long lines…), each with the JSON path.',
    inputSchema: {type: 'object', properties: {pack: PACK_ARG}, required: ['pack']},
    run: args => {
      const result = readPack(packText(args.pack), undefined, {route: loadRoute()});
      return text({
        ok: result.ok,
        errors: result.ok ? [] : result.errors,
        warnings: result.warnings,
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
      return text(`Saved ${file}.\nIn Exile Desk: open the Builds tab (it loads the folder), pick the build with "Use".${warn}`);
    },
  },
  {
    name: 'list_packs',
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

export function handle(message: Request): unknown {
  const reply = (result: unknown) => ({jsonrpc: '2.0', id: message.id, result});
  const fail = (code: number, msg: string) => ({jsonrpc: '2.0', id: message.id ?? null, error: {code, message: msg}});
  switch (message.method) {
    case 'initialize':
      return reply({
        protocolVersion: typeof message.params?.protocolVersion === 'string' ? message.params.protocolVersion : PROTOCOL,
        capabilities: {tools: {listChanged: false}},
        serverInfo: {name: 'exile-desk', version: VERSION},
        instructions: 'Exile Desk guide packs: call get_guidelines first, then write the pack, validate_pack, and add_pack.',
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({tools: tools.map(({name, description, inputSchema}) => ({name, description, inputSchema}))});
    case 'tools/call': {
      const tool = tools.find(t => t.name === message.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${String(message.params?.name)}`);
      try {
        return reply(tool.run((message.params?.arguments as Record<string, unknown>) ?? {}));
      } catch (error) {
        return reply(text(`Failed: ${error instanceof Error ? error.message : String(error)}`, true));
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
    const response = handle(message);
    if (response) process.stdout.write(JSON.stringify(response) + '\n');
  });
  lines.on('close', () => process.exit(0));
  process.stderr.write(`exile-desk MCP ${VERSION}: packs folder ${packsDir()}\n`);
}

// Started as a program (not imported by a test).
if (/[\\/]mcp\.ts$/.test(process.argv[1] ?? '')) serve();
