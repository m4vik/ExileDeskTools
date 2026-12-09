// Кнопки «−» и «+» у строк модов в выдаче трейда (с 0.6.0).
// «+» — добавить мод в фильтры поиска (группа «И»), «−» — исключить предметы с
// этим модом (группа «НЕ»). Повторный клик по активной кнопке убирает мод.
// Поиск сам не запускается — как у сайта: правим форму, «Search» жмёт человек.
//
// Работает в мире страницы (world: MAIN): форма поиска — Vuex store сайта
// (#trade.__vue_app__ → provides.store), правим её теми же мутациями, что и сам
// сайт (pushStatGroup / setStatFilter / removeStatFilter / removeStatGroup), и,
// как сайт после каждой правки, зовём root.save(true) — он обновляет адрес
// (root — компонент трейда, который сайт раздаёт через provide/inject, см. findRoot).
// Сетевых запросов нет. Нет store или save — кнопок нет, сайт не трогаем.
(() => {
  // ── Логика без DOM (её проверяет dev/test_modfilter.mjs) ──────────────────

  // Те же правки массива групп, что делают мутации сайта.
  const applyOp = (stats, type, p) => {
    if (type === 'pushStatGroup') stats.push({ filters: p.filters || [], type: p.type });
    else if (type === 'setStatFilter') {
      const f = stats[p.group].filters;
      if (p.index !== undefined) f.splice(p.index, 1, p.value); else f.push(p.value);
    } else if (type === 'removeStatFilter') stats[p.group].filters.splice(p.index, 1);
    else if (type === 'removeStatGroup') stats.splice(p.group, 1);
  };

  const clone = (stats) => (stats || []).map((g) => ({ ...g, filters: (g.filters || []).map((f) => ({ ...f })) }));

  // Где стоит мод: 'and' / 'not' (включённый фильтр во включённой группе) или null.
  const statState = (stats, id) => {
    let res = null;
    for (const g of stats || []) {
      if (g.disabled || (g.type !== 'and' && g.type !== 'not')) continue;
      for (const f of g.filters || []) {
        if (f.id !== id || f.disabled) continue;
        if (g.type === 'and') return 'and';
        res = 'not';
      }
    }
    return res;
  };

  // Что сделать по клику: список мутаций сайта. Индексы считаются по копии
  // формы, на которой мутации проигрываются по очереди, — после удаления группы
  // номера следующих сдвигаются ровно так же, как у сайта.
  const planToggle = (stats, id, mode) => {
    const s = clone(stats);
    const ops = [];
    const run = (type, payload) => { ops.push({ type, payload }); applyOp(s, type, payload); };
    const find = (type, enabledOnly) => {
      for (let g = 0; g < s.length; g++) {
        if (s[g].type !== type) continue;
        const i = s[g].filters.findIndex((f) => f.id === id && !(enabledOnly && f.disabled));
        if (i >= 0) return { g, i };
      }
      return null;
    };
    const removeAt = ({ g, i }) => {
      run('removeStatFilter', { group: g, index: i });
      // Опустевшую группу убираем, кроме первой — она родная «Фильтр свойств».
      if (g > 0 && s[g].filters.length === 0) run('removeStatGroup', { group: g });
    };

    if (statState(s, id) === mode) {
      // Повторный клик: убрать все включённые копии из групп этого типа.
      let at;
      while ((at = find(mode, true))) removeAt(at);
      return ops;
    }
    const off = find(mode, false);
    if (off && !s[off.g].disabled) {
      // Стоит, но выключен галочкой — включаем, а не дублируем.
      run('setStatFilter', { group: off.g, index: off.i, value: { ...s[off.g].filters[off.i], disabled: false } });
    } else {
      const g = s.findIndex((x) => x.type === mode && !x.disabled);
      const f = { id, value: {}, disabled: false };
      if (g >= 0) run('setStatFilter', { group: g, value: f });
      else run('pushStatGroup', { type: mode, filters: [f] });
    }
    // Из противоположной группы — убрать (перенос «И» ↔ «НЕ»).
    const other = mode === 'and' ? 'not' : 'and';
    let at;
    while ((at = find(other, false))) removeAt(at);
    return ops;
  };

  // Корень трейда — компонент с save(): сайт отдаёт его своим компонентам через
  // provide({ root }) и сам берёт через inject('root'). До 08.12.2026 им был корень
  // приложения; 08.12 сайт обернул приложение (App → [трейд, Teleport]), старый путь
  // _vnode.component привёл к оболочке без save() — кнопки молча пропали. Поэтому ищем
  // по дереву компонентов (в ширину), как сайт: первый, кто отдаёт root с save().
  // Та же функция — в tierpick.js и original.js (проверяет dev/test_root.mjs).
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
    globalThis.__pbbModfilterTest = { applyOp, planToggle, statState, findRoot };
    return;
  }

  // ── Страница ────────────────────────────────────────────────────────────

  // Перезагрузили расширение — старая копия в мире страницы живёт дальше.
  // Работает последняя: старая видит чужой токен и выключается.
  const TOKEN = {};
  window.__pbbModfilter = TOKEN;
  const alive = () => window.__pbbModfilter === TOKEN;

  const app = () => {
    const el = document.getElementById('trade');
    return el && el.__vue_app__;
  };
  const store = () => {
    const a = app();
    const s = a && a._context && a._context.provides && a._context.provides.store;
    return s && s.state && s.state.persistent && typeof s.commit === 'function' ? s : null;
  };
  // Найденный корень помним, пока сайт его не размонтировал.
  let rootCache = null;
  const root = () => {
    if (rootCache && rootCache.$ && !rootCache.$.isUnmounted) return rootCache;
    return (rootCache = findRoot(app()));
  };
  const save = () => {
    const r = root();
    if (r && typeof r.save === 'function') r.save(true);
  };
  const ready = () => {
    const r = root();
    return !!(store() && r && typeof r.save === 'function');
  };

  // Язык: <html lang>, иначе поддомен — как в panel.js.
  const SUBDOMAIN_LANG = { www: 'en', ru: 'ru', br: 'pt', th: 'th', de: 'de', fr: 'fr', es: 'es', jp: 'ja' };
  const I18N = {
    en: { add: 'Add this mod to the search filters', addOn: 'Remove this mod from the search filters',
      not: 'Hide items with this mod', notOn: 'Stop hiding items with this mod', then: 'Then press “{s}”' },
    ru: { add: 'Добавить мод в фильтры поиска', addOn: 'Убрать мод из фильтров поиска',
      not: 'Скрыть предметы с этим модом', notOn: 'Больше не скрывать предметы с этим модом', then: 'Затем нажмите «{s}»' },
    pt: { add: 'Adicionar este modificador aos filtros', addOn: 'Remover este modificador dos filtros',
      not: 'Ocultar itens com este modificador', notOn: 'Parar de ocultar itens com este modificador', then: 'Depois clique em “{s}”' },
    th: { add: 'เพิ่มม็อดนี้ในตัวกรองการค้นหา', addOn: 'เอาม็อดนี้ออกจากตัวกรองการค้นหา',
      not: 'ซ่อนไอเทมที่มีม็อดนี้', notOn: 'เลิกซ่อนไอเทมที่มีม็อดนี้', then: 'จากนั้นกด “{s}”' },
    de: { add: 'Diese Modifikation zu den Suchfiltern hinzufügen', addOn: 'Diese Modifikation aus den Suchfiltern entfernen',
      not: 'Gegenstände mit dieser Modifikation ausblenden', notOn: 'Gegenstände mit dieser Modifikation nicht mehr ausblenden', then: 'Dann auf „{s}“ klicken' },
    fr: { add: 'Ajouter ce modificateur aux filtres', addOn: 'Retirer ce modificateur des filtres',
      not: 'Masquer les objets avec ce modificateur', notOn: 'Ne plus masquer les objets avec ce modificateur', then: 'Puis cliquez sur « {s} »' },
    es: { add: 'Añadir este modificador a los filtros', addOn: 'Quitar este modificador de los filtros',
      not: 'Ocultar objetos con este modificador', notOn: 'Dejar de ocultar objetos con este modificador', then: 'Después pulsa «{s}»' },
    ja: { add: 'このMODを検索フィルターに追加', addOn: 'このMODを検索フィルターから外す',
      not: 'このMODを持つアイテムを除外', notOn: 'このMODを持つアイテムの除外をやめる', then: 'その後「{s}」を押してください' },
  };
  const langCode = () => {
    const params = new URLSearchParams(location.search);
    let code = params.get('ptb-lang') || (document.documentElement.lang || '').slice(0, 2).toLowerCase();
    if (!I18N[code]) code = SUBDOMAIN_LANG[location.hostname.split('.')[0]] || 'en';
    return code;
  };
  const L = I18N[langCode()];

  // Подпись родной кнопки поиска — из самой страницы, на её языке.
  const searchLabel = () => {
    const b = document.querySelector('.search-btn');
    const t = b && b.textContent.trim();
    return t || 'Search';
  };

  // С какого предмета взят мод: база предмета для меню тиров (src/tierpick.js) —
  // когда в поиске нет базы, «T» показывает лестницы под этот предмет, а не под все.
  // Предметы выдачи сайт держит в store: transient.search.active.results[…].items[id строки].
  const origins = () => (window.__pbbModOrigin = window.__pbbModOrigin || {});
  const baseOfRow = (el) => {
    const row = el.closest('.row[data-id]');
    const st = store();
    const t = st && st.state.transient;
    const res = t && t.search && t.search.active && t.search.active.results;
    if (!row || !res) return null;
    for (const k of Object.keys(res)) {
      const e = res[k] && res[k].items && res[k].items[row.dataset.id];
      const it = e && e.item;
      if (!it) continue;
      // У модов уника тиров нет — его база меню тиров ничего не скажет.
      if (it.rarity === 'Unique' || [3, 9, 10].includes(it.frameType)) return null;
      const base = it.baseType;
      if (typeof base === 'string' && base) return base;
    }
    return null;
  };

  // Кнопки — всегда в правом краю строки, в одном столбце. У сайта там своя колонка
  // .lc.r (название мода и «(≥11)» при наведении, position: absolute; right: 0), но она
  // есть не у каждой строки (у второй строки гибрида её нет). Где её нет — своя такая же.
  // Строке с кнопками — одинаковые поля слева и справа: короткий текст остаётся по центру как
  // был, а длинный (моды карт, контрактов) переносится раньше и не уходит под кнопки. Колонки
  // сайта .lc.l / .lc.r и наша .pbb-mf-r стоят от рамки карточки — поля их не двигают.
  const CSS = `
.item-mod.pbb-mf-line{padding-left:34px;padding-right:34px}
.pbb-mf-r{position:absolute;right:0;padding:0 10px}
.pbb-mf{display:inline-flex;gap:3px;margin-left:6px;vertical-align:1px;opacity:0;transition:opacity .08s}
.item-mod:hover .pbb-mf,.pbb-mf.pbb-on{opacity:1}
.pbb-mf-b{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
  width:14px;height:14px;border-radius:2px;cursor:pointer;
  font:700 12px/1 Verdana,Arial,sans-serif;color:#c8c8c8;
  background:rgba(0,0,0,.55);border:1px solid rgba(200,200,200,.35)}
.pbb-mf-b:hover{color:#fff;border-color:rgba(255,255,255,.7)}
.pbb-mf-b.pbb-add:hover{background:rgba(46,125,50,.6)}
.pbb-mf-b.pbb-rm:hover{background:rgba(179,38,30,.6)}
.pbb-mf-b.pbb-add.pbb-act{background:#2e7d32;border-color:#4caf50;color:#fff}
.pbb-mf-b.pbb-rm.pbb-act{background:#b3261e;border-color:#e5534b;color:#fff}
.item-mod[data-pbb-mf="and"]{background:rgba(46,160,67,.18)}
.item-mod[data-pbb-mf="not"]{background:rgba(200,45,45,.2)}
`;
  const ensureStyle = () => {
    let s = document.getElementById('pbb-mf-style');
    if (s && s.textContent === CSS) return;
    if (!s) {
      s = document.createElement('style');
      s.id = 'pbb-mf-style';
      (document.head || document.documentElement).appendChild(s);
    }
    s.textContent = CSS;
  };

  const makeBox = (id) => {
    const box = document.createElement('span');
    box.className = 'pbb-mf';
    box.dataset.id = id;
    for (const [cls, text] of [['pbb-rm', '−'], ['pbb-add', '+']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pbb-mf-b ' + cls;
      b.textContent = text;
      box.appendChild(b);
    }
    return box;
  };

  const paint = (box, mod, state) => {
    const [rm, add] = box.children;
    rm.classList.toggle('pbb-act', state === 'not');
    add.classList.toggle('pbb-act', state === 'and');
    box.classList.toggle('pbb-on', !!state);
    const then = L.then.replace('{s}', searchLabel());
    const tAdd = state === 'and' ? L.addOn : L.add + '\n' + then;
    const tRm = state === 'not' ? L.notOn : L.not + '\n' + then;
    if (add.title !== tAdd) add.title = tAdd;
    if (rm.title !== tRm) rm.title = tRm;
    if (state) { if (mod.getAttribute('data-pbb-mf') !== state) mod.setAttribute('data-pbb-mf', state); }
    else if (mod.hasAttribute('data-pbb-mf')) mod.removeAttribute('data-pbb-mf');
  };

  // Куда класть кнопки: колонка сайта .lc.r, иначе своя (.pbb-mf-r) на том же месте.
  const holderOf = (mod) => {
    const site = mod.querySelector(':scope > .lc.r');
    const own = mod.querySelector(':scope > .pbb-mf-r');
    if (site) { if (own) own.remove(); return site; }
    if (own) return own;
    const h = document.createElement('span');
    h.className = 'pbb-mf-r';
    mod.appendChild(h);
    return h;
  };

  const decorate = () => {
    if (!alive()) return;
    const st = store();
    if (!st || !ready()) return;
    ensureStyle();
    const stats = st.state.persistent.stats;
    for (const mod of document.querySelectorAll('.resultset .item-mod')) {
      const field = mod.querySelector(':scope > [data-field^="stat."]');
      let box = mod.querySelector('.pbb-mf');
      if (!field) {
        if (box) box.remove();
        const own = mod.querySelector(':scope > .pbb-mf-r');
        if (own) own.remove();
        if (mod.classList.contains('pbb-mf-line')) mod.classList.remove('pbb-mf-line');
        continue;
      }
      if (!mod.classList.contains('pbb-mf-line')) mod.classList.add('pbb-mf-line');
      const id = field.getAttribute('data-field').slice(5);
      if (box && box.dataset.id !== id) { box.remove(); box = null; }
      if (!box) box = makeBox(id);
      const holder = holderOf(mod);
      // Сайт дорисовал свою колонку позже — кнопки переезжают в неё (в конец).
      if (box.parentElement !== holder || box.nextSibling) holder.appendChild(box);
      paint(box, mod, statState(stats, id));
    }
  };

  let queued = false;
  const schedule = () => {
    if (queued || !alive()) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; decorate(); });
  };

  const onClick = (e) => {
    if (!alive()) return;
    const b = e.target instanceof Element && e.target.closest('.pbb-mf-b');
    if (!b) return;
    // Свой клик — сайту не отдаём (строка мода у сайта кликабельна: сортировка).
    e.preventDefault();
    e.stopPropagation();
    if (e.type !== 'click') return;
    const st = store();
    const id = b.parentElement && b.parentElement.dataset.id;
    if (!st || !id || !ready()) return;
    const ops = planToggle(st.state.persistent.stats, id, b.classList.contains('pbb-add') ? 'and' : 'not');
    // База предмета — до мутаций: tierpick перерисуется по подписке на store сразу.
    const after = clone(st.state.persistent.stats);
    for (const op of ops) applyOp(after, op.type, op.payload);
    const base = statState(after, id) ? baseOfRow(b) : null;
    if (base) origins()[id] = base; else delete origins()[id];
    for (const op of ops) st.commit(op.type, op.payload);
    if (ops.length) save();
    schedule();
  };
  for (const type of ['click', 'mousedown', 'mouseup', 'dblclick']) document.addEventListener(type, onClick, true);

  // Старые кнопки прошлой копии — убрать, чтобы не было дублей.
  for (const old of document.querySelectorAll('.pbb-mf')) old.remove();

  let subscribed = null;
  const watch = () => {
    const st = store();
    if (st && subscribed !== st) {
      subscribed = st;
      st.subscribe(() => schedule());
    }
  };
  const mo = new MutationObserver(() => {
    if (!alive()) { mo.disconnect(); return; }
    watch();
    schedule();
  });
  const start = () => {
    mo.observe(document.documentElement, { childList: true, subtree: true });
    watch();
    schedule();
  };
  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
