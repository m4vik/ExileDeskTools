// Выпадашка тиров «T» в строке фильтра статов (с 0.6.0).
// Кнопка между названием стата и полем «мин»: список тиров этого мода для искомого
// предмета (база из поиска → её тип, категория → все типы класса, иначе все лестницы),
// как на craftofexile.com. Клик по тиру ставит границу тира в фильтр: «мин» — если у
// лестницы лучший тир с бо́льшим значением, «макс» — если с меньшим (−28% Charges per use).
// «Любой тир» очищает мин и макс. Поиск сам не запускается.
//
// Мир страницы (world: MAIN): форма — Vuex store сайта, правим мутацией setStatFilter и
// зовём root.save(true), как сам сайт (root — см. findRoot). Таблица тиров — window.__PBB_MODS__ из
// src/mods/<язык>.js (PoE1, dev/make_mods.py) или src/mods2/<язык>.js (PoE2, dev/make_mods2.mjs). Запросов нет.
(() => {
  // ── Логика без DOM (её проверяет dev/test_tierpick.mjs) ───────────────────
  const GROUP_ORDER = ['base', 'shaper', 'elder', 'crusader', 'hunter', 'redeemer', 'warlord',
    'exarch', 'eater', 'essence', 'veiled', 'crafted'];

  // Стат фрактурного мода — те же тиры, что у обычного. На trade2 так же и у очернённого
  // (desecrated: после раскрытия — обычный мод из того же пула).
  const keyFor = (id) => {
    if (typeof id !== 'string') return id;
    if (id.startsWith('fractured.')) return 'explicit.' + id.slice(10);
    if (id.startsWith('desecrated.')) return 'explicit.' + id.slice(11);
    return id;
  };

  const optionOf = (v) => (v && typeof v === 'object' ? v.option : v);

  const kindsOfBase = (D, name) => {
    const k = name ? D.bases[name] : undefined;
    return k === undefined ? null : Array.isArray(k) ? k : [k];
  };

  // Типы баз под поиск: [номера] или null (без типа — все лестницы).
  // Порядок: база из поиска → база предмета, с которого мод взят кнопкой «+/−»
  // (origin; если в поиске есть категория — только когда предмет из неё) →
  // категория → все. from — имя базы предмета, когда контекст взят с него.
  const contextKinds = (p, D, origin) => {
    const type = optionOf(p && p.type);
    const byType = kindsOfBase(D, type);
    if (byType) return { kinds: byType, exact: true };
    const tf = p && p.filters && p.filters.type_filters;
    const cat = optionOf(tf && tf.filters && tf.filters.category);
    const byCat = cat && D.cats[cat] ? D.cats[cat] : null;
    const byOrigin = kindsOfBase(D, origin);
    if (byOrigin && (!byCat || byOrigin.every((k) => byCat.includes(k)))) {
      return { kinds: byOrigin, exact: true, from: origin };
    }
    if (byCat) return { kinds: byCat, exact: false };
    return { kinds: null, exact: false };
  };

  // Лестницы с одинаковыми числами — для фильтра это один и тот же выбор: гибрид
  // «броня / уклонение / ЭЩ / барьер + восстановление» на разных базах, одна и та же
  // лестница на одноручном и двуручном оружии. Ключ — группа, аффикс, направление и
  // числа тиров; уровни и названия у склеенных могут отличаться (показываем все).
  // Ищут уник (выбрано имя или редкость «уникальный») — тиров у его модов нет, кнопку не показываем.
  const uniqueSearch = (p) => {
    if (optionOf(p && p.name)) return true;
    const tf = p && p.filters && p.filters.type_filters;
    const r = optionOf(tf && tf.filters && tf.filters.rarity);
    return r === 'unique' || r === 'uniquefoil';
  };

  const ladderKey = (L) => [L[0], L[1], L[4], L[3].map((t) => `${t[2]}:${t[3]}:${t[4] || ''}`).join('|')].join('#');

  // Лестницы стата в контексте: [{lad, lads, kinds}], по порядку групп.
  // lad — первая из склеенных (по ней числа и направление), lads — все.
  const sectionsFor = (D, id, kinds) => {
    const out = [];
    const byKey = new Map();
    for (const [li, si] of D.stats[keyFor(id)] || []) {
      const set = D.sets[si];
      const inter = kinds ? set.filter((k) => kinds.includes(k)) : set;
      if (!inter.length) continue;
      const lad = D.ladders[li];
      const key = ladderKey(lad);
      const sec = byKey.get(key);
      if (sec) {
        if (!sec.lads.includes(lad)) sec.lads.push(lad);
        for (const k of inter) if (!sec.kinds.includes(k)) sec.kinds.push(k);
        continue;
      }
      const s = { lad, lads: [lad], kinds: inter.slice() };
      byKey.set(key, s);
      out.push(s);
    }
    const rank = (s) => GROUP_ORDER.indexOf(s.lad[0]) * 4 + (s.lad[1] === 'p' ? 0 : s.lad[1] === 's' ? 1 : 2);
    return out.sort((a, b) => rank(a) - rank(b));
  };

  // Подписи тира n у склеенных лестниц: уровни (мин, макс) и разные названия.
  const tierInfo = (D, lads, n) => {
    const lv = lads.map((L) => L[3][n][0]);
    const names = [...new Set(lads.map((L) => D.names[L[3][n][1]] || '').filter(Boolean))];
    return { lo: Math.min(...lv), hi: Math.max(...lv), names };
  };

  const same = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9;

  // Какой тир сейчас стоит в фильтре: номер (1…) или 0.
  const currentTier = (sections, value) => {
    const v = value || {};
    for (const { lad } of sections) {
      const dir = lad[4];
      for (let n = 0; n < lad[3].length; n++) {
        const [, , lo, hi] = lad[3][n];
        if (dir > 0 ? same(v.min, lo) : same(v.max, hi)) return n + 1;
      }
    }
    return 0;
  };

  // Новое значение фильтра после выбора тира (tier = null — «Любой тир»).
  const valueWithTier = (value, lad, tier) => {
    const v = { ...(value || {}) };
    if (!tier) { delete v.min; delete v.max; return v; }
    const [, , lo, hi] = tier;
    if (lad[4] > 0) v.min = lo; else v.max = hi;
    return v;
  };

  // Корень трейда — компонент с save(), который сайт раздаёт через provide({ root }).
  // 08.12.2026 сайт обернул приложение (App → [трейд, Teleport]) — ищем по дереву
  // компонентов, а не по пути. Подробности — у той же функции в modfilter.js.
  const findRoot = (app) => {
    const queue = [app && app._container && app._container._vnode];
    for (let n = 0; n < queue.length && n < 5000; n++) {
      const v = queue[n];
      if (!v || typeof v !== 'object') continue;
      if (Array.isArray(v)) { queue.push(...v); continue; }
      const c = v.component;
      if (c) {
        const r = (c.provides && c.provides.root) || c.proxy;
        if (r && typeof r.save === 'function') return r;
        queue.push(c.subTree);
      }
      if (Array.isArray(v.children)) queue.push(...v.children);
    }
    return null;
  };

  if (typeof document === 'undefined') {
    globalThis.__pbbTierpickTest = { keyFor, contextKinds, uniqueSearch, sectionsFor, tierInfo, currentTier, valueWithTier, findRoot };
    return;
  }

  // ── Страница ────────────────────────────────────────────────────────────
  const TOKEN = {};
  window.__pbbTierpick = TOKEN;
  const alive = () => window.__pbbTierpick === TOKEN;

  const app = () => { const el = document.getElementById('trade'); return el && el.__vue_app__; };
  const store = () => {
    const a = app();
    const s = a && a._context && a._context.provides && a._context.provides.store;
    return s && s.state && s.state.persistent && typeof s.commit === 'function' ? s : null;
  };
  let rootCache = null;
  const root = () => {
    if (rootCache && rootCache.$ && !rootCache.$.isUnmounted) return rootCache;
    return (rootCache = findRoot(app()));
  };
  const save = () => { const r = root(); if (r && typeof r.save === 'function') r.save(true); };
  const data = () => {
    const D = window.__PBB_MODS__;
    return D && D.stats && D.ladders ? D : null;
  };
  const statText = (id) => {
    const r = root();
    const f = r && r.static_ && r.static_.knownStatsFlat;
    const e = f && f[id];
    return e && e.text ? e.text : '';
  };
  // База предмета, с которого мод взят кнопкой «+/−» (пишет src/modfilter.js).
  const origins = () => window.__pbbModOrigin || {};
  const ctxFor = (st, D, id) => contextKinds(st.state.persistent, D, origins()[id]);

  const CSS = `
.pbb-tp{display:table-cell;vertical-align:top;width:1%;white-space:nowrap}
.pbb-tp-btn{all:unset;box-sizing:border-box;height:30px;min-width:38px;padding:0 6px;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:2px;
  font:13px FontinSmallcaps,Verdana,sans-serif;color:#a38d6d;background:rgb(30,33,36);
  border-left:1px solid rgba(0,0,0,.6);white-space:nowrap}
.pbb-tp-btn:hover,.pbb-tp-btn.pbb-open{color:#fff8e1;background:rgb(42,46,50)}
.pbb-tp-btn.pbb-set{color:#e2c48f}
.pbb-tp-btn i{font-style:normal;font-size:9px;opacity:.75;margin-left:1px}
.pbb-tp-menu{position:absolute;z-index:2147483000;min-width:400px;max-width:560px;max-height:62vh;overflow:auto;
  background:#0b0b0b;border:1px solid #5a4a30;border-radius:4px;box-shadow:0 6px 24px rgba(0,0,0,.75);
  font:13px FontinSmallcaps,Verdana,sans-serif;color:#c8c8c8;padding:4px 0 6px}
.pbb-tp-menu .pbb-h{padding:6px 12px 7px;color:#e2c48f;font-size:13px;border-bottom:1px solid #2c261b;margin-bottom:2px}
.pbb-tp-menu .pbb-h small{display:block;color:#8a7a5c;font-size:11px;margin-top:2px}
.pbb-tp-menu .pbb-g{padding:7px 12px 3px;color:#a38d6d;font-size:12px;border-top:1px solid #1e1a13;margin-top:3px}
.pbb-tp-menu .pbb-g:first-of-type{border-top:0}
.pbb-tp-menu .pbb-g small{color:#7a6c52;font-size:11px}
.pbb-tp-menu .pbb-r{display:grid;grid-template-columns:28px minmax(110px,1fr) 52px minmax(118px,auto);gap:10px;align-items:baseline;
  padding:3px 12px;cursor:pointer;white-space:nowrap}
.pbb-tp-menu.pbb-wide .pbb-r{grid-template-columns:28px minmax(110px,1fr) 74px minmax(118px,auto)}
.pbb-tp-menu .pbb-r:hover,.pbb-tp-menu .pbb-r.pbb-kb{background:rgba(255,255,255,.07)}
.pbb-tp-menu .pbb-r.pbb-cur{background:rgba(163,141,109,.22)}
.pbb-tp-menu .pbb-r b{font-weight:400;color:#d6b87a}
.pbb-tp-menu .pbb-r .pbb-n{overflow:hidden;text-overflow:ellipsis;color:#c8c8c8}
.pbb-tp-menu .pbb-r .pbb-l{color:#7f7f7f;font-size:12px;text-align:right}
.pbb-tp-menu .pbb-r .pbb-v{color:#8888ff;text-align:right}
.pbb-tp-menu .pbb-any{color:#a38d6d}
.pbb-tp-menu .pbb-none{padding:8px 12px;color:#7f7f7f}
`;
  const ensureStyle = () => {
    let s = document.getElementById('pbb-tp-style');
    if (s && s.textContent === CSS) return;
    if (!s) {
      s = document.createElement('style');
      s.id = 'pbb-tp-style';
      (document.head || document.documentElement).appendChild(s);
    }
    s.textContent = CSS;
  };

  // Строка фильтра у сайта — таблица (.filter-body { display: table }), поэтому кнопка —
  // своя ячейка (table-cell), а не flex: иначе строка вырастает и кнопка съезжает вниз.
  // Строки фильтров правой колонки → (группа, номер) по порядку, как в state.stats.
  const rows = (st) => {
    const pane = document.querySelector('.search-advanced-pane.brown');
    if (!pane) return [];
    const stats = st.state.persistent.stats || [];
    const out = [];
    pane.querySelectorAll(':scope > .filter-group').forEach((g, gi) => {
      const list = g.querySelectorAll(':scope > .filter-group-body > .filter.full-span');
      const filters = stats[gi] && stats[gi].filters;
      if (!filters || filters.length !== list.length) return;
      list.forEach((row, i) => out.push({ row, gi, i, filter: filters[i] }));
    });
    return out;
  };

  const fmt = (v) => String(Math.round(v * 100) / 100);
  const rangeText = (t) => (t[4] ? t[4] : (t[2] === t[3] ? fmt(t[2]) : `${fmt(t[2])}–${fmt(t[3])}`));

  const kindsLabel = (D, kinds) => {
    const byClass = new Map();
    for (const k of kinds) {
      const [c, a] = D.kinds[k];
      if (!byClass.has(c)) byClass.set(c, []);
      byClass.get(c).push(a);
    }
    const parts = [];
    for (const [c, attrs] of byClass) {
      const named = [...new Set(attrs.filter(Boolean))];
      // Все типы класса с атрибутом (СИЛ, ЛОВ…) — просто «Сапоги»: без атрибута бывают
      // только особые базы вроде «Тапочек проворства», ради них список не разворачиваем.
      const allNamed = new Set(D.kinds.filter((x) => x[0] === c && x[1]).map((x) => x[1]));
      const full = !named.length || named.length === allNamed.size;
      parts.push(full ? D.classes[c] : `${D.classes[c]} (${named.join(', ')})`);
    }
    return parts.join(', ');
  };

  let menu = null; // {el, btn, gi, i, id, items: [{el, lad, tier}], kb}

  const closeMenu = () => {
    if (!menu) return;
    menu.el.remove();
    menu.btn.classList.remove('pbb-open');
    menu = null;
  };

  const apply = (lad, tier) => {
    const st = store();
    if (!st || !menu) return;
    const g = st.state.persistent.stats[menu.gi];
    const f = g && g.filters[menu.i];
    if (!f || f.id !== menu.id) { closeMenu(); return; }
    const value = valueWithTier(f.value, lad, tier);
    st.commit('setStatFilter', { group: menu.gi, index: menu.i, value: { ...f, value, disabled: !!f.disabled } });
    save();
    closeMenu();
    schedule();
  };

  const openMenu = (btn, gi, i, filter) => {
    closeMenu();
    const D = data();
    const st = store();
    if (!D || !st) return;
    const L = D.labels;
    const ctx = ctxFor(st, D, filter.id);
    const secs = sectionsFor(D, filter.id, ctx.kinds);
    const cur = currentTier(secs, filter.value);
    const el = document.createElement('div');
    el.className = 'pbb-tp-menu';
    el.setAttribute('role', 'listbox');
    const items = [];
    const head = document.createElement('div');
    head.className = 'pbb-h';
    head.textContent = statText(filter.id) || filter.id;
    if (ctx.from) {
      const sm = document.createElement('small');
      sm.textContent = L.from.replace('{b}', ctx.from);
      head.appendChild(sm);
    }
    el.appendChild(head);
    const addRow = (cls, cells, lad, tier, isCur) => {
      const r = document.createElement('div');
      r.className = 'pbb-r ' + cls + (isCur ? ' pbb-cur' : '');
      r.setAttribute('role', 'option');
      for (const [c, text, title] of cells) {
        const s = document.createElement(c === 'b' ? 'b' : 'span');
        if (c !== 'b') s.className = c;
        s.textContent = text;
        if (title) s.title = title;
        r.appendChild(s);
      }
      el.appendChild(r);
      items.push({ el: r, lad, tier });
    };
    addRow('pbb-any', [['b', ''], ['pbb-n', L.any], ['pbb-l', ''], ['pbb-v', '']], null, null, false);
    if (!secs.length) {
      const n = document.createElement('div');
      n.className = 'pbb-none';
      n.textContent = L.none;
      el.appendChild(n);
    }
    let marked = false;
    for (const { lad, lads, kinds } of secs) {
      const g = document.createElement('div');
      g.className = 'pbb-g';
      const affix = lad[1] === 'p' ? L.prefix : lad[1] === 's' ? L.suffix : '';
      const group = lad[0] === 'base' ? '' : L[lad[0]] || lad[0];
      g.textContent = [group, affix].filter(Boolean).join(' · ');
      const extra = [];
      if (!ctx.exact) extra.push(kindsLabel(D, kinds));
      // Второй стат гибрида. У склеенных лестниц он бывает разный (броня у СИЛ-баз,
      // уклонение у ЛОВ…) — тогда коротко «+ второй стат по базе», список — по наведению.
      const pairs = [...new Set(lads.map((x) => (x[2] || []).map(statText).filter(Boolean).join(', ')))];
      if (pairs.length === 1 && pairs[0]) extra.push('+ ' + pairs[0]);
      else if (pairs.length > 1) {
        extra.push(pairs.includes('') ? L.mixedSome : L.mixed);
        g.title = pairs.map((p) => (p ? '+ ' + p : L.alone)).join('\n');
      }
      if (extra.length) {
        const sm = document.createElement('small');
        sm.textContent = (g.textContent ? ' · ' : '') + extra.join(' · ');
        g.appendChild(sm);
      }
      el.appendChild(g);
      const dir = lad[4];
      lad[3].forEach((t, n) => {
        const isCur = !marked && cur === n + 1 && (dir > 0 ? same((filter.value || {}).min, t[2]) : same((filter.value || {}).max, t[3]));
        if (isCur) marked = true;
        const info = tierInfo(D, lads, n);
        const lvl = !info.hi ? '' : info.lo === info.hi || !info.lo ? `${L.ilvl} ${info.hi}` : `${L.ilvl} ${info.lo}–${info.hi}`;
        if (info.lo && info.lo !== info.hi) el.classList.add('pbb-wide');
        const name = info.names.join(' / ');
        addRow('', [['b', 'T' + (n + 1)], ['pbb-n', name, info.names.length > 1 ? info.names.join('\n') : ''],
          ['pbb-l', lvl], ['pbb-v', rangeText(t)]], lad, t, isCur);
      });
    }
    document.body.appendChild(el);
    // Под кнопкой, по правому краю; не влезает вниз — над ней.
    const r = btn.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = r.right - w;
    left = Math.max(8, Math.min(left, document.documentElement.clientWidth - w - 8));
    let top = r.bottom + 2;
    if (top + h > window.innerHeight - 8 && r.top - h - 2 > 8) top = r.top - h - 2;
    el.style.left = `${left + window.scrollX}px`;
    el.style.top = `${top + window.scrollY}px`;
    btn.classList.add('pbb-open');
    menu = { el, btn, gi, i, id: filter.id, items, kb: -1 };
    const curItem = items.find((x) => x.el.classList.contains('pbb-cur'));
    if (curItem) curItem.el.scrollIntoView({ block: 'nearest' });
  };

  const decorate = () => {
    if (!alive()) return;
    const st = store();
    const D = data();
    const r = root();
    if (!st || !D || !r || typeof r.save !== 'function') return;
    ensureStyle();
    // Мод убрали из формы (крестик сайта, новый поиск) — забыть, с какого предмета он был.
    const o = origins();
    const inForm = new Set();
    for (const g of st.state.persistent.stats || []) for (const f of g.filters || []) inForm.add(f.id);
    for (const id of Object.keys(o)) if (!inForm.has(id)) delete o[id];
    const noTiers = uniqueSearch(st.state.persistent);
    if (noTiers) closeMenu();
    const seen = new Set();
    for (const { row, gi, i, filter } of rows(st)) {
      const body = row.querySelector(':scope > .filter-body');
      if (!body) continue;
      let cell = body.querySelector(':scope > .pbb-tp');
      const secs = filter && filter.id && !noTiers ? sectionsFor(D, filter.id, ctxFor(st, D, filter.id).kinds) : [];
      if (!secs.length) { if (cell) cell.remove(); continue; }
      if (!cell) {
        cell = document.createElement('span');
        cell.className = 'pbb-tp';
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pbb-tp-btn';
        cell.appendChild(b);
        const sep = body.querySelector(':scope > .sep');
        body.insertBefore(cell, sep || null);
      }
      seen.add(cell);
      const b = cell.firstChild;
      b.dataset.gi = gi;
      b.dataset.i = i;
      b.dataset.id = filter.id;
      const n = currentTier(secs, filter.value);
      const label = n ? `≥T${n}` : 'T';
      if (b.dataset.label !== label) {
        b.dataset.label = label;
        b.textContent = label;
        if (!n) { const i2 = document.createElement('i'); i2.textContent = '▾'; b.appendChild(i2); }
      }
      b.classList.toggle('pbb-set', !!n);
      const title = D.labels.title;
      if (b.title !== title) b.title = title;
    }
    // Меню открыто, а его строки уже нет (удалили фильтр) — закрыть.
    if (menu && !document.contains(menu.btn)) closeMenu();
  };

  let queued = false;
  const schedule = () => {
    if (queued || !alive()) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; decorate(); });
  };

  const onPointer = (e) => {
    if (!alive()) return;
    const t = e.target instanceof Element ? e.target : null;
    const btn = t && t.closest('.pbb-tp-btn');
    if (btn) {
      // Название стата у сайта кликабельно (меняет стат) — наш клик ему не отдаём.
      e.preventDefault();
      e.stopPropagation();
      if (e.type !== 'click') return;
      if (menu && menu.btn === btn) { closeMenu(); return; }
      const st = store();
      const gi = +btn.dataset.gi, i = +btn.dataset.i;
      const f = st && st.state.persistent.stats[gi] && st.state.persistent.stats[gi].filters[i];
      if (f && f.id === btn.dataset.id) openMenu(btn, gi, i, f);
      return;
    }
    if (!menu) return;
    const row = t && t.closest('.pbb-tp-menu .pbb-r');
    if (row) {
      e.preventDefault();
      e.stopPropagation();
      if (e.type !== 'click') return;
      const it = menu.items.find((x) => x.el === row);
      if (it) apply(it.lad, it.tier);
      return;
    }
    if (t && t.closest('.pbb-tp-menu')) return;
    if (e.type === 'mousedown') closeMenu();
  };
  for (const type of ['click', 'mousedown', 'mouseup']) document.addEventListener(type, onPointer, true);

  document.addEventListener('keydown', (e) => {
    if (!alive() || !menu) return;
    const n = menu.items.length;
    if (e.key === 'Escape') { closeMenu(); e.preventDefault(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (menu.kb >= 0) menu.items[menu.kb].el.classList.remove('pbb-kb');
      menu.kb = ((menu.kb < 0 ? (e.key === 'ArrowDown' ? -1 : 0) : menu.kb) + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      const it = menu.items[menu.kb];
      it.el.classList.add('pbb-kb');
      it.el.scrollIntoView({ block: 'nearest' });
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && menu.kb >= 0) {
      const it = menu.items[menu.kb];
      apply(it.lad, it.tier);
      e.preventDefault();
    }
  }, true);
  window.addEventListener('resize', () => closeMenu());

  // Прошлая копия (перезагрузили расширение) — убрать её кнопки и меню.
  for (const old of document.querySelectorAll('.pbb-tp, .pbb-tp-menu')) old.remove();

  let subscribed = null;
  const watch = () => {
    const st = store();
    if (st && subscribed !== st) {
      subscribed = st;
      st.subscribe(() => schedule());
    }
  };
  const mo = new MutationObserver((list) => {
    if (!alive()) { mo.disconnect(); return; }
    // Свои вставки (кнопка, меню) не повод пересчитывать.
    if (list.every((m) => [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 1 &&
      (n.classList.contains('pbb-tp') || n.classList.contains('pbb-tp-menu') || n.closest && n.closest('.pbb-tp-menu'))))) return;
    watch();
    schedule();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  watch();
  schedule();
})();
