// Live Search presets for a league start, as an ExileDesk Trade workspace export.
//
//   node scripts/live-search-presets.mjs            → trade/presets/live-search-league-start.json
//   node scripts/live-search-presets.mjs --check    → also runs every search on Standard (trade API, no login)
//
// Import the file in Trade: Settings → Trading → Workspace → Import → Merge. Every search is stored as
// a query (`q`), not a site search id, so it belongs to no league: it runs in the league picked in the
// top bar. A query row gets its live id the first time it is opened, and only then can it go live
// (GGG allows 20 live searches at once, one folder here = at most 20).
//
// Names and bases are checked against the trade site's item list (vendored, refreshed with EE2 data).
// Uniques the trade site does not list yet (data-mined for the new league) are kept in their own folder
// and marked; they are checked again on launch day with --check.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ITEMS = path.join(root, 'trade/desktop/src/vendor/ee2-query/data/trade/items.json');
const OUT = path.join(root, 'trade/presets/live-search-league-start.json');

const items = JSON.parse(fs.readFileSync(ITEMS, 'utf8')).result.flatMap(c => c.entries);
const uniqueBases = new Map();
for (const e of items) if (e.flags?.unique) uniqueBases.set(e.name, [...uniqueBases.get(e.name) ?? [], e.type]);
const bases = new Set(items.filter(e => !e.flags?.unique).map(e => e.type));
const problems = [];

// ---- query builders (pathofexile.com/api/trade2/search payload) ----------------------------------
function query({name, type, category, rarity, ilvl, sockets, reqLevel, corrupted, stats = [], status = 'securable'}) {
  const filters = {};
  const put = (group, id, value) => ((filters[group] ??= {filters: {}}).filters[id] = value);
  if (category) put('type_filters', 'category', {option: category});
  if (rarity) put('type_filters', 'rarity', {option: rarity});
  if (ilvl) put('type_filters', 'ilvl', {min: ilvl});
  if (sockets) put('equipment_filters', 'rune_sockets', {min: sockets});
  if (reqLevel) put('req_filters', 'lvl', {min: reqLevel});
  if (corrupted !== undefined) put('misc_filters', 'corrupted', {option: String(corrupted)});
  const q = {status: {option: status}, ...(name ? {name} : {}), ...(type ? {type} : {}),
    stats: stats.length ? stats : [{type: 'and', filters: []}], ...(Object.keys(filters).length ? {filters} : {})};
  return {query: q, sort: {price: 'asc'}};
}
const stat = (id, min, max) => ({id, value: {...(min !== undefined ? {min} : {}), ...(max !== undefined ? {max} : {})}, disabled: false});
const and = (...filters) => ({type: 'and', filters});
const count = (min, ...filters) => ({type: 'count', value: {min}, filters});

let seq = 0;
const node = (name, q) => ({
  id: `n_preset_${++seq}`, kind: 'search', name, auto: false, type: 'search', slug: null, live: false, done: false,
  armed: false, notify: {sound: true, orb: true, os: false}, q: JSON.stringify(q),
});
const folder = (name, children) => {
  if (children.length > 20) throw Error(`${name}: ${children.length} searches, a live set is 20`);
  return {id: `n_preset_${++seq}`, kind: 'folder', name, open: false, children};
};

/** A unique by name and base, checked against the trade item list. `unlisted`: not on trade yet. */
function unique(label, name, type, extra = {}, {unlisted = false} = {}) {
  const known = uniqueBases.get(name);
  if (!unlisted && !known?.includes(type)) problems.push(`${name} — ${type}: not on the trade site (${known?.join(', ') ?? 'no such unique'})`);
  if (unlisted && known) problems.push(`${name} is on the trade site now: move it out of the launch-day folder`);
  return node(label, query({name, type, rarity: 'unique', ...extra}));
}
function base(label, type, extra) {
  if (type && !bases.has(type)) problems.push(`${type}: no such base`);
  return node(label, query({type, ...extra}));
}

// ---- stats --------------------------------------------------------------------------------------
const S = {
  fromNothing: k => `explicit.stat_2422708892|${k}`,
  skillLevel: k => `explicit.stat_448592698|${k}`,
  spirit: {wolf: 'explicit.stat_3504441212', stag: 'explicit.stat_3685424517', cat: 'explicit.stat_2839557359'},
  leftRing: 'explicit.stat_513747733', rightRing: 'explicit.stat_3885501357', charmSlots: 'implicit.stat_1416292992',
  allAttributes: 'explicit.stat_1379411836', recoverBeforeHit: 'explicit.stat_1990472846',
  rarity: 'explicit.stat_3917489142', eleRes: 'pseudo.pseudo_total_elemental_resistance', life: 'pseudo.pseudo_total_life',
  es: 'pseudo.pseudo_total_energy_shield', moveSpeed: 'pseudo.pseudo_increased_movement_speed',
  spellLevels: 'explicit.stat_124131830', projectileLevels: 'explicit.stat_1202301673', minionLevels: 'explicit.stat_2162097452',
  attackSpeed: 'explicit.stat_681332047', castSpeed: 'explicit.stat_2891184298', critChance: 'explicit.stat_587431675',
  critBonus: 'explicit.stat_3556824919', spiritFlat: 'explicit.stat_3981240776',
};
const KEYSTONE = {CI: 56349, MoM: 45918, EB: 57513, RT: 44017, NecroTalisman: 39935, AvatarOfFire: 18684, GiantsBlood: 32349,
  VaalPact: 33369, WhispersOfDoom: 47759, PainAttunement: 55048, IronReflexes: 28492, UnwaveringStance: 14540, Conduit: 33979,
  EleEquilibrium: 46742, ZealotsOath: 52, BloodMagic: 51749};
const SKILL = {LightningArrow: 156, IceShot: 61, TornadoShot: 44, RainOfArrows: 48, Spark: 154, Arc: 98, BallLightning: 30, Comet: 37,
  FrostBomb: 157, Flameblast: 15, Firestorm: 29, EssenceDrain: 139, Contagion: 159, RaiseZombie: 97, DetonateDead: 78, BoneCage: 145};

// ---- the folders ---------------------------------------------------------------------------------
const tree = [
  folder('01 Старт 0–24 ч · дорогие уники (снайп мисспрайсов)', [
    unique('P1 · Headhunter', 'Headhunter', 'Heavy Belt'),
    unique('P1 · Mageblood', 'Mageblood', 'Utility Belt'),
    unique("P1 · Runeseeker's Call", "Runeseeker's Call", 'Runic Fork'),
    unique("P1 · Kalandra's Touch", "Kalandra's Touch", 'Ring'),
    unique('P1 · The Ordained', 'The Ordained', 'Grand Spear'),
    unique("P1 · Safrin's Resolve", "Safrin's Resolve", 'Ring'),
    unique("P1 · Olroth's Resolve", "Olroth's Resolve", 'Ultimate Life Flask'),
    unique("P1 · Eshtera's Path", "Eshtera's Path", 'Ring'),
    unique('P2 · Death Articulated', 'Death Articulated', 'Ornate Gauntlets'),
    unique('P2 · Voices', 'Voices', 'Sapphire'),
    unique('P2 · Rite of Passage', 'Rite of Passage', 'Golden Charm'),
    unique('P2 · Rathpith Globe (нерф в 1.0?)', 'Rathpith Globe', 'Sacred Focus'),
    unique('P2 · The Taming (нерф в 1.0?)', 'The Taming', 'Prismatic Ring'),
    unique('P2 · Sandstorm Visage', 'Sandstorm Visage', 'Chain Tiara'),
    unique("P2 · Zaida's Longevity", "Zaida's Longevity", 'Ring'),
    unique('P2 · Tabula Rasa', 'Tabula Rasa', 'Garment'),
    unique('P2 · Grand Spectrum', 'Grand Spectrum', 'Ruby'),
    unique('P3 · Against the Darkness', 'Against the Darkness', 'Time-Lost Diamond'),
    unique('P3 · Controlled Metamorphosis', 'Controlled Metamorphosis', 'Diamond'),
    unique('P3 · The Adorned (нерф в 1.0?)', 'The Adorned', 'Diamond'),
  ]),
  folder('02 Старт · флип уников 1–3 div', [
    unique("P1 · Alpha's Howl", "Alpha's Howl", 'Armoured Cap'),
    unique('P1 · Svalinn', 'Svalinn', 'Crucible Tower Shield'),
    unique('P1 · Morior Invictus', 'Morior Invictus', 'Grand Regalia'),
    unique('P1 · Astramentis', 'Astramentis', 'Stellar Amulet'),
    unique('P1 · Undying Hate', 'Undying Hate', 'Timeless Jewel'),
    unique('P1 · Guiding Palm of the Mind', 'Guiding Palm of the Mind', 'Shrine Sceptre'),
    unique('P2 · Guiding Palm of the Eye', 'Guiding Palm of the Eye', 'Shrine Sceptre'),
    unique('P2 · Guiding Palm of the Heart', 'Guiding Palm of the Heart', 'Shrine Sceptre'),
    unique('P2 · Skin of the Loyal', 'Skin of the Loyal', 'Garment'),
    unique('P2 · Periphery', 'Periphery', 'Heartwood Shortbow'),
    unique('P2 · Sine Aequo', 'Sine Aequo', 'Grand Manchettes'),
    unique('P2 · The Fall of the Axe', 'The Fall of the Axe', 'Silver Charm'),
    unique('P2 · Choir of the Storm', 'Choir of the Storm', 'Jade Amulet'),
    unique("P2 · Lavianga's Spirits", "Lavianga's Spirits", 'Gargantuan Mana Flask'),
    unique("P2 · Cadiro's Gambit (нерф в 1.0?)", "Cadiro's Gambit", 'Primed Quiver'),
    unique('P3 · Sacred Flame (нерф в 1.0?)', 'Sacred Flame', 'Shrine Sceptre'),
    unique('P3 · Dream Fragments', 'Dream Fragments', 'Sapphire Ring'),
    unique('P3 · Hand of Wisdom and Action', 'Hand of Wisdom and Action', 'Furtive Wraps'),
    unique('P3 · The Desperate Alliance', 'The Desperate Alliance', 'Vase Relic'),
    unique('P3 · Visions of Paradise', 'Visions of Paradise', 'Irradiated Tablet'),
  ]),
  folder('03 Анти-бот · роллы и ноды (часы 12–96)', [
    unique('P1 · From Nothing · Chaos Inoculation', 'From Nothing', 'Diamond', {stats: [and(stat(S.fromNothing(KEYSTONE.CI)))]}),
    unique('P1 · From Nothing · MoM / EB / RT', 'From Nothing', 'Diamond',
      {stats: [count(1, ...[KEYSTONE.MoM, KEYSTONE.EB, KEYSTONE.RT].map(k => stat(S.fromNothing(k))))]}),
    unique('P2 · From Nothing · Necro Talisman / Avatar of Fire / Giant’s Blood / Vaal Pact / Whispers', 'From Nothing', 'Diamond',
      {stats: [count(1, ...[KEYSTONE.NecroTalisman, KEYSTONE.AvatarOfFire, KEYSTONE.GiantsBlood, KEYSTONE.VaalPact, KEYSTONE.WhispersOfDoom]
        .map(k => stat(S.fromNothing(k))))]}),
    unique('P3 · From Nothing · прочие кистоуны', 'From Nothing', 'Diamond',
      {stats: [count(1, ...[KEYSTONE.PainAttunement, KEYSTONE.IronReflexes, KEYSTONE.UnwaveringStance, KEYSTONE.Conduit,
        KEYSTONE.EleEquilibrium, KEYSTONE.ZealotsOath, KEYSTONE.BloodMagic].map(k => stat(S.fromNothing(k))))]}),
    unique('P1 · Prism of Belief · луки +3', 'Prism of Belief', 'Diamond',
      {stats: [count(1, ...[SKILL.LightningArrow, SKILL.IceShot, SKILL.TornadoShot, SKILL.RainOfArrows].map(k => stat(S.skillLevel(k), 3)))]}),
    unique('P1 · Prism of Belief · спеллы +3', 'Prism of Belief', 'Diamond',
      {stats: [count(1, ...[SKILL.Spark, SKILL.Arc, SKILL.BallLightning, SKILL.Comet, SKILL.FrostBomb, SKILL.Flameblast, SKILL.Firestorm,
        SKILL.EssenceDrain, SKILL.Contagion].map(k => stat(S.skillLevel(k), 3)))]}),
    unique('P2 · Prism of Belief · миньоны +3', 'Prism of Belief', 'Diamond',
      {stats: [count(1, ...[SKILL.RaiseZombie, SKILL.DetonateDead, SKILL.BoneCage].map(k => stat(S.skillLevel(k), 3)))]}),
    unique('P1 · Ingenuity · 3 чарм-слота + кольца 28+', 'Ingenuity', 'Utility Belt',
      {stats: [and(stat(S.charmSlots, 3), stat(S.leftRing, 28), stat(S.rightRing, 28))]}),
    unique('P2 · Ingenuity · кольца 29+ (любые слоты)', 'Ingenuity', 'Utility Belt',
      {stats: [and(stat(S.leftRing, 29), stat(S.rightRing, 29))]}),
    unique("P1 · Ventor's Gamble · rarity 30+ / res 70+ / life 40+", "Ventor's Gamble", 'Gold Ring',
      {stats: [and(stat(S.rarity, 30), stat(S.eleRes, 70), stat(S.life, 40))]}),
    unique('P2 · Astramentis · атрибуты 95+', 'Astramentis', 'Stellar Amulet', {stats: [and(stat(S.allAttributes, 95))]}),
    unique('P2 · Defiance of Destiny · recover 29+', 'Defiance of Destiny', 'Jade Amulet', {stats: [and(stat(S.recoverBeforeHit, 29))]}),
    unique('P1 · Rite of Passage · Wolf / Stag / Cat', 'Rite of Passage', 'Golden Charm',
      {stats: [count(1, stat(S.spirit.wolf), stat(S.spirit.stag), stat(S.spirit.cat))]}),
    unique('P2 · Headhunter · не коррапт', 'Headhunter', 'Heavy Belt', {corrupted: false}),
    unique('P3 · Megalomaniac (добавить ноды по мете)', 'Megalomaniac', 'Diamond'),
    unique('P3 · Heart of the Well (добавить статы по мете)', 'Heart of the Well', 'Diamond'),
  ]),
  folder('04 Холд · редкие и дорожающие (дни 1–7)', [
    unique('P1 · Temporalis', 'Temporalis', 'Silk Robe'),
    unique('P1 · The Last Flame', 'The Last Flame', 'Incense Relic'),
    unique('P1 · Bursting Decay', 'Bursting Decay', 'Unset Ring'),
    unique('P1 · The Gnashing Sash', 'The Gnashing Sash', 'Wide Belt'),
    unique('P2 · The Grand Project', 'The Grand Project', 'Irradiated Tablet'),
  ]),
  folder('05 Эндгейм · базы ilvl 82 и жёлтые (день 2+)', [
    base('P1 · Ancestral Tiara · ilvl 82', 'Ancestral Tiara', {rarity: 'normal', ilvl: 82, corrupted: false}),
    base('P1 · Absent Amulet · ilvl 82', 'Absent Amulet', {rarity: 'normal', ilvl: 82, corrupted: false}),
    base('P1 · Refined Breach Ring · не коррапт', 'Refined Breach Ring', {rarity: 'nonunique', corrupted: false}),
    base('P2 · Breach Ring · ilvl 82', 'Breach Ring', {rarity: 'normal', ilvl: 82, corrupted: false}),
    base('P2 · Biostatic Ring · не коррапт', 'Biostatic Ring', {rarity: 'nonunique', corrupted: false}),
    base('P1 · Нагрудники ilvl 82 · 2 сокета', undefined, {category: 'armour.chest', rarity: 'normal', ilvl: 82, sockets: 2, reqLevel: 65, corrupted: false}),
    base('P2 · Луки ilvl 82 · 2 сокета', undefined, {category: 'weapon.bow', rarity: 'normal', ilvl: 82, sockets: 2, reqLevel: 65, corrupted: false}),
    base('P2 · Арбалеты ilvl 82 · 2 сокета', undefined, {category: 'weapon.crossbow', rarity: 'normal', ilvl: 82, sockets: 2, reqLevel: 65, corrupted: false}),
    base('P2 · Двуручка ilvl 82 · 2 сокета', undefined, {category: 'weapon.twomelee', rarity: 'normal', ilvl: 82, sockets: 2, reqLevel: 65, corrupted: false}),
    base('P2 · Посохи ilvl 82 · 2 сокета', undefined, {category: 'weapon.warstaff', rarity: 'normal', ilvl: 82, sockets: 2, reqLevel: 65, corrupted: false}),
    base('P3 · Ванды ilvl 82', undefined, {category: 'weapon.wand', rarity: 'normal', ilvl: 82, reqLevel: 65, corrupted: false}),
    base('P3 · Фокусы ilvl 82', undefined, {category: 'armour.focus', rarity: 'normal', ilvl: 82, reqLevel: 65, corrupted: false}),
    node('P1 · Жёлтые ботинки · MS 35 · res 80+ · life 60+', query({category: 'armour.boots', rarity: 'rare',
      stats: [and(stat(S.moveSpeed, 35), stat(S.eleRes, 80), stat(S.life, 60))]})),
    node('P2 · Жёлтые ботинки · MS 30+ · ES 60+ · res 60+', query({category: 'armour.boots', rarity: 'rare',
      stats: [and(stat(S.moveSpeed, 30), stat(S.es, 60), stat(S.eleRes, 60))]})),
    node('P1 · Жёлтые амулеты · +3 скиллы · life 70 / ES 40 / spirit 35', query({category: 'accessory.amulet', rarity: 'rare',
      stats: [count(1, stat(S.spellLevels, 3), stat(S.projectileLevels, 3), stat(S.minionLevels, 3)),
        count(1, stat(S.life, 70), stat(S.es, 40), stat(S.spiritFlat, 35))]})),
    node('P2 · Жёлтые ванды · +3 спелл · cast 25+', query({category: 'weapon.wand', rarity: 'rare',
      stats: [and(stat(S.spellLevels, 3), stat(S.castSpeed, 25))]})),
    node('P2 · Жёлтые колчаны · +2 снаряды · AS 8+', query({category: 'armour.quiver', rarity: 'rare',
      stats: [and(stat(S.projectileLevels, 2), stat(S.attackSpeed, 8))]})),
    node('P3 · Жёлтые перчатки · AS 10+ · 2 сокета', query({category: 'armour.gloves', rarity: 'rare', sockets: 2,
      stats: [and(stat(S.attackSpeed, 10))]})),
  ]),
  folder('06 Новые уники 1.0 · проверить в день запуска', [
    unique('NEW · Windripper', 'Windripper', 'Greatbow', {}, {unlisted: true}),
    unique('NEW · Abyssus', 'Abyssus', 'Goliath Greathelm', {}, {unlisted: true}),
    unique('NEW · Hand of Weeping Black', 'Hand of Weeping Black', 'Rattling Sceptre', {}, {unlisted: true}),
    unique('NEW · The Watcher in the Dark', 'The Watcher in the Dark', 'Rotwood Oar', {}, {unlisted: true}),
    unique('NEW · Ashcaller', 'Ashcaller', 'Searing Wand', {}, {unlisted: true}),
    unique('NEW · Gatecrasher', 'Gatecrasher', 'Sturdy Crossbow', {}, {unlisted: true}),
    unique('NEW · The Wanderer', 'The Wanderer', 'Leather Vest', {}, {unlisted: true}),
    unique('NEW · Benevolence', 'Benevolence', 'Commander Sword', {}, {unlisted: true}),
  ]),
];

if (problems.length) {
  console.error('Preset problems:\n  ' + problems.join('\n  '));
  process.exitCode = 1;
}
fs.mkdirSync(path.dirname(OUT), {recursive: true});
fs.writeFileSync(OUT, JSON.stringify({version: 2, exportedAt: '2026-12-10T00:00:00.000Z', tree}, null, 2) + '\n');
const searches = tree.flatMap(f => f.children);
console.log(`${OUT}: ${tree.length} folders, ${searches.length} searches`);

// ---- --check: run every search on a live league (default Standard), slowly ------------------------
if (process.argv.includes('--check')) {
  const league = process.argv[process.argv.indexOf('--check') + 1]?.startsWith('--') === false
    ? process.argv[process.argv.indexOf('--check') + 1] : 'Standard';
  const UA = 'ExileDeskTools-presets/1.0 (https://github.com/m4vik/ExileDeskTools)';
  // --from N: skip the first N searches (resume an interrupted check).
  const from = process.argv.includes('--from') ? Number(process.argv[process.argv.indexOf('--from') + 1]) || 0 : 0;
  let index = 0;
  for (const f of tree) for (const s of f.children) {
    if (index++ < from) continue;
    const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
    if (only && !only.some(word => s.name.includes(word))) continue;
    const res = await fetch(`https://www.pathofexile.com/api/trade2/search/poe2/${encodeURIComponent(league)}`, {
      method: 'POST', headers: {'Content-Type': 'application/json', 'User-Agent': UA}, body: s.q,
    });
    const body = await res.json().catch(() => ({}));
    console.log(`${res.status} ${String(body.total ?? body.error?.message ?? '?').padStart(6)}  ${f.name.slice(0, 2)} ${s.name}`);
    // Rules "hits:period:penalty", state "used:period:blocked" for each window. One search every 11 s
    // stays inside 30 per 5 minutes; when any window is one or two hits from its limit, wait it out.
    const rules = (res.headers.get('x-rate-limit-ip') ?? '').split(',').map(w => w.split(':').map(Number));
    const state = (res.headers.get('x-rate-limit-ip-state') ?? '').split(',').map(w => w.split(':').map(Number));
    const close = rules.find(([limit, period], i) => state[i] && state[i][1] === period && state[i][0] >= limit - 2);
    // A 429 blocks the whole IP (Trade's own live search too) for the window's penalty: stop at once.
    if (res.status === 429) {
      console.log(`Rate limited: retry in ${res.headers.get('retry-after') ?? '?'} s with --from ${index - 1}`);
      break;
    }
    const wait = close ? close[1] * 1000 / close[0] * 3 : 12_000;
    await new Promise(r => setTimeout(r, wait));
  }
}
