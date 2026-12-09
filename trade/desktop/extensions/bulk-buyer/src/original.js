// Кнопка ORIGINAL под формой поиска (с 0.7.0): одним нажатием выставляет в форме
// набор «оригинального предмета» — по умолчанию «Нет» у осквернённых, нечестивых,
// вырожденных и т. п. в «Разном» и «Имеет # влияний» в группе «НЕ». Набор человек
// меняет в панели (⚙ → «Кнопка ORIGINAL»), панель передаёт его сюда атрибутом
// data-pbb-original у <html> и событием pbb-original.
// Повторное нажатие (кнопка горит — форма совпадает с набором) — поля набора снова «Все».
// Поиск сам не запускается — «Поиск» жмёт человек (решение Евгена 30.11).
//
// Мир страницы (world: MAIN), как modfilter: форма — Vuex store сайта, правим её
// мутациями сайта (setPropertyFilter / setFilterGroupDisabled — «Разное»;
// pushStatGroup / setStatFilter / removeStatFilter / removeStatGroup — влияние),
// после — root.save(true), как сайт (root — см. findRoot). Сетевых запросов нет.
(() => {
  const D = globalThis.__pbbOriginal;
  if (!D) return;

  // ── Логика без DOM (её проверяет dev/test_original.mjs) ──────────────────

  const applyOp = (stats, type, p) => {
    if (type === 'pushStatGroup') stats.push({ filters: p.filters || [], type: p.type });
    else if (type === 'setStatFilter') {
      const f = stats[p.group].filters;
      if (p.index !== undefined) f.splice(p.index, 1, p.value); else f.push(p.value);
    } else if (type === 'removeStatFilter') stats[p.group].filters.splice(p.index, 1);
    else if (type === 'removeStatGroup') stats.splice(p.group, 1);
  };
  const clone = (stats) => (stats || []).map((g) => ({ ...g, filters: (g.filters || []).map((f) => ({ ...f })) }));

  // Фильтр кнопки — стат без чисел (как у Евгена на скрине: «Имеет # влияний» без мин/макс).
  // С мин/макс — это фильтр, который человек поставил сам: кнопка его своим не считает и не удаляет.
  const blank = (f) => !f.value || Object.values(f.value).every((v) => v === '' || v == null);

  // Стат стоит так, как ставит кнопка: включённая копия без чисел во включённой группе type
  // и ни одной включённой копии в противоположной группе.
  const statMatch = (stats, id, type) => {
    let ok = false;
    for (const g of stats || []) {
      if (g.disabled || (g.type !== 'and' && g.type !== 'not')) continue;
      for (const f of g.filters || []) {
        if (f.id !== id || f.disabled) continue;
        if (g.type !== type) return false;
        if (blank(f)) ok = true;
      }
    }
    return ok;
  };

  const active = (cfg) => D.FIELDS.filter((f) => cfg[f.key] === 'yes' || cfg[f.key] === 'no');
  const want = (mode) => (mode === 'yes' ? 'true' : 'false');
  const groupOf = (mode) => (mode === 'yes' ? 'and' : 'not');
  const misc = (p) => (p && p.filters && p.filters.misc_filters) || null;
  const miscVal = (p, key) => {
    const g = misc(p);
    const f = g && g.filters && g.filters[key];
    return f && f.option != null ? String(f.option) : null;
  };
  const miscOff = (p) => !!(misc(p) && misc(p).disabled);

  // Форма уже совпадает с набором — кнопка горит.
  const isOn = (p, cfg) => {
    const act = active(cfg);
    if (!act.length) return false;
    for (const f of act) {
      if (f.stat) { if (!statMatch(p.stats, f.stat, groupOf(cfg[f.key]))) return false; }
      else if (miscOff(p) || miscVal(p, f.key) !== want(cfg[f.key])) return false;
    }
    return true;
  };

  // Правки групп статов проигрываем на копии — номера групп после удаления
  // сдвигаются так же, как у сайта.
  const statOps = (stats) => {
    const s = clone(stats);
    const ops = [];
    const run = (type, payload) => { ops.push({ type, payload }); applyOp(s, type, payload); };
    // Первая копия в группах type, подходящая под pred(фильтр, номер группы).
    const find = (type, pred) => {
      for (let g = 0; g < s.length; g++) {
        if (s[g].type !== type) continue;
        const i = s[g].filters.findIndex((f) => pred(f, g));
        if (i >= 0) return { g, i };
      }
      return null;
    };
    const removeAt = ({ g, i }) => {
      run('removeStatFilter', { group: g, index: i });
      // Опустевшую группу убираем, кроме первой — она родная «Фильтр свойств».
      if (g > 0 && s[g].filters.length === 0) run('removeStatGroup', { group: g });
    };
    return {
      ops,
      // Стат без чисел должен стоять в группе type (and / not), в противоположной — ни одной
      // копии (её перекрываем, как и поля «Разного»). Свои копии человека с числами в группе
      // type не трогаем.
      ensure(id, type) {
        const mine = (f) => f.id === id && blank(f);
        if (!find(type, (f, g) => mine(f) && !f.disabled && !s[g].disabled)) {
          const off = find(type, (f, g) => mine(f) && f.disabled && !s[g].disabled);
          if (off) {
            run('setStatFilter', { group: off.g, index: off.i, value: { ...s[off.g].filters[off.i], value: {}, disabled: false } });
          } else {
            const g = s.findIndex((x) => x.type === type && !x.disabled);
            const f = { id, value: {}, disabled: false };
            if (g >= 0) run('setStatFilter', { group: g, value: f });
            else run('pushStatGroup', { type, filters: [f] });
          }
        }
        const other = type === 'and' ? 'not' : 'and';
        let at;
        while ((at = find(other, (f) => f.id === id))) removeAt(at);
      },
      // Убрать свои (без чисел) включённые копии стата из включённых групп type.
      drop(id, type) {
        let at;
        while ((at = find(type, (f, g) => f.id === id && blank(f) && !f.disabled && !s[g].disabled))) removeAt(at);
      },
    };
  };

  // Выставить набор: поля «Разного» и стат влияния. То, что стояло в этих полях, перекрываем.
  const planApply = (p, cfg) => {
    const ops = [];
    const act = active(cfg);
    if (act.some((f) => !f.stat) && miscOff(p)) {
      ops.push({ type: 'setFilterGroupDisabled', payload: { type: 'filters', group: 'misc_filters', disable: false } });
    }
    for (const f of act) {
      if (f.stat || miscVal(p, f.key) === want(cfg[f.key])) continue;
      ops.push({ type: 'setPropertyFilter', payload: { group: 'misc_filters', index: f.key, value: { option: want(cfg[f.key]) } } });
    }
    const so = statOps(p.stats);
    for (const f of act) if (f.stat) so.ensure(f.stat, groupOf(cfg[f.key]));
    return ops.concat(so.ops);
  };

  // Снять набор: поля набора — снова «Все», стат влияния убрать.
  const planClear = (p, cfg) => {
    const ops = [];
    const act = active(cfg);
    for (const f of act) {
      if (f.stat || miscVal(p, f.key) !== want(cfg[f.key])) continue;
      ops.push({ type: 'setPropertyFilter', payload: { group: 'misc_filters', index: f.key, value: {} } });
    }
    const so = statOps(p.stats);
    for (const f of act) if (f.stat) so.drop(f.stat, groupOf(cfg[f.key]));
    return ops.concat(so.ops);
  };

  const plan = (p, cfg) => (isOn(p, cfg) ? planClear(p, cfg) : planApply(p, cfg));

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
    globalThis.__pbbOriginalTest = { applyOp, statMatch, isOn, planApply, planClear, plan, findRoot };
    return;
  }

  // ── Страница ────────────────────────────────────────────────────────────

  // Перезагрузили расширение — старая копия в мире страницы живёт дальше.
  // Работает последняя: старая видит чужой токен и выключается.
  const TOKEN = {};
  window.__pbbOriginalBtn = TOKEN;
  const alive = () => window.__pbbOriginalBtn === TOKEN;

  const app = () => {
    const el = document.getElementById('trade');
    return el && el.__vue_app__;
  };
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
  const save = () => {
    const r = root();
    if (r && typeof r.save === 'function') r.save(true);
  };

  const SUBDOMAIN_LANG = { www: 'en', ru: 'ru', br: 'pt', th: 'th', de: 'de', fr: 'fr', es: 'es', jp: 'ja' };
  const langCode = () => {
    const params = new URLSearchParams(location.search);
    let code = params.get('ptb-lang') || (document.documentElement.lang || '').slice(0, 2).toLowerCase();
    if (!D.LABELS[code]) code = SUBDOMAIN_LANG[location.hostname.split('.')[0]] || 'en';
    return D.LABELS[code] ? code : 'en';
  };
  const L = D.LABELS[langCode()];

  // Набор из панели. Пока панель его не прислала — набор по умолчанию.
  const readCfg = () => {
    let v = null;
    try { v = JSON.parse(document.documentElement.getAttribute('data-pbb-original') || 'null'); } catch { v = null; }
    return D.normalize(v);
  };

  const searchLabel = () => {
    const b = document.querySelector('#trade .controls .search-btn');
    const t = b && b.textContent.trim();
    return t || 'Search';
  };

  // Тонкий золотой контур без заливки (Евген 30.11 выбрал вариант «B»: прежняя оранжевая
  // кнопка перебивала «Поиск», а главная — «Поиск»). Нажатая — рамка и текст ярче, лёгкая
  // подложка. Высота — как у кнопок сайта (34 px), шрифт системный.
  // Окно от 1200 px: «Поиск» у сайта — 60% средней колонки, кнопка стоит в пустом
  // месте справа от него (слева от неё до края «Поиска» 8 px), «Поиск» не двигается.
  // Уже 1200 px сайт растягивает «Поиск» на всю колонку — тогда «Поиск» чуть уже,
  // кнопка рядом в той же строке.
  const CSS = `
#trade .controls .controls-center.pbb-og-host{position:relative}
#trade .controls button.pbb-og{position:absolute;top:0;left:calc(80% + 5px);box-sizing:border-box;
  width:92px;min-width:0;height:34px;min-height:34px;margin:0;padding:0 8px;vertical-align:top;
  border:1px solid rgba(200,162,74,.28);border-radius:3px;background:transparent;color:rgba(200,162,74,.8);
  font:600 11px/32px "Segoe UI",system-ui,-apple-system,Arial,sans-serif;letter-spacing:.1em;
  text-transform:uppercase;text-align:center;white-space:nowrap;cursor:pointer;
  transition:background .12s,color .12s,border-color .12s}
#trade .controls button.pbb-og:hover{background:rgba(200,162,74,.08);border-color:rgba(200,162,74,.55);color:#E0BE7E}
#trade .controls button.pbb-og:active{transform:translateY(1px)}
#trade .controls button.pbb-og.pbb-og-on{background:rgba(200,162,74,.12);border-color:#C8A24A;color:#F2CF86}
#trade .controls button.pbb-og.pbb-og-on:hover{background:rgba(200,162,74,.18);border-color:#E0BE7E;color:#F8DDA0}
#trade .controls button.pbb-og:focus-visible{outline:1px solid #C8A24A;outline-offset:1px}
@media (max-width:1199px){
  #trade .controls .controls-center.pbb-og-host .search-btn{width:calc(100% - 100px)}
  #trade .controls button.pbb-og{position:relative;top:auto;left:auto;margin-left:6px}
}
`;
  const ensureStyle = () => {
    let s = document.getElementById('pbb-og-style');
    if (s && s.textContent === CSS) return;
    if (!s) {
      s = document.createElement('style');
      s.id = 'pbb-og-style';
      (document.head || document.documentElement).appendChild(s);
    }
    s.textContent = CSS;
  };

  let btn = null;
  const makeBtn = () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pbb-og';
    b.textContent = 'ORIGINAL';
    return b;
  };

  const tipFor = (on, cfg) => {
    const act = active(cfg);
    if (!act.length) return L.empty;
    const lines = act.map((f) => {
      const name = f.stat ? `${L.fields[f.key]} (${L.influenceTip})` : L.fields[f.key];
      return `• ${name}: ${L.modes[cfg[f.key]]}`;
    });
    const head = on ? L.clear : L.apply;
    const tail = on ? [] : ['', L.then.replace('{s}', searchLabel())];
    return [head, ...lines, ...tail, '', L.setup].join('\n');
  };

  const decorate = () => {
    if (!alive()) return;
    const st = store();
    const search = document.querySelector('#trade .controls .controls-center > .search-btn');
    // Только вкладка «Поиск предметов» (на «Оптовом обмене» своя форма).
    const show = !!(st && search && st.state.persistent.tab === 'search' && root());
    for (const old of document.querySelectorAll('.pbb-og')) if (old !== btn || !show) old.remove();
    for (const h of document.querySelectorAll('.pbb-og-host')) if (!show || h !== search.parentElement) h.classList.remove('pbb-og-host');
    if (!show) return;
    ensureStyle();
    if (!btn) btn = makeBtn();
    const host = search.parentElement;
    if (!host.classList.contains('pbb-og-host')) host.classList.add('pbb-og-host');
    if (btn.parentElement !== host || btn.previousElementSibling !== search) search.after(btn);
    const cfg = readCfg();
    const on = isOn(st.state.persistent, cfg);
    btn.classList.toggle('pbb-og-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    const tip = tipFor(on, cfg);
    if (btn.title !== tip) btn.title = tip;
  };

  let queued = false;
  const schedule = () => {
    if (queued || !alive()) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; decorate(); });
  };

  const onClick = (e) => {
    if (!alive()) return;
    const b = e.target instanceof Element && e.target.closest('button.pbb-og');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const st = store();
    if (!st || !root()) return;
    const ops = plan(st.state.persistent, readCfg());
    for (const op of ops) st.commit(op.type, op.payload);
    if (ops.length) save();
    schedule();
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('pbb-original', schedule);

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
