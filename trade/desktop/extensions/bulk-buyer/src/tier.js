// Тир уника и где он падает — в правом краю шапки карточки лота, двумя строками
// (по просьбе Евгена 23.11): сверху тир «T2», снизу коротко «Глобальный дроп» или
// имя босса; подробности — по наведению. Только из таблицы src/tier/<язык>.js
// (собирает dev/make_tiers.py из файлов игры, poewiki и Path of Building) — никаких
// запросов. Тир есть только там, где источники сходятся; нет данных — нет надписи.
// Данные лотов — из тех же ответов API трейда, что пересылает hook.js.
(() => {
  if (window.top !== window) return;
  if (location.pathname.startsWith('/trade2')) return; // тиры уников — PoE 1
  const DATA = globalThis.PTB_TIER;
  if (!DATA || !DATA.items) return;

  // Подписи подсказки: русский сайт — по-русски, остальные — по-английски (места дропа в
  // таблице тоже английские). На стенде язык — ?ptb-lang=.
  const I18N = {
    en: { tier: 'Drop tier: T{t} (T0 is the rarest, T5 the most common)' },
    ru: { tier: 'Тир дропа: T{t} (T0 — реже всего, T5 — чаще всего)' },
  };
  const params = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();
  const L = (params.get('ptb-lang') === 'ru' || DATA.lang === 'ru') ? I18N.ru : I18N.en;
  const fmt = (s, v) => s.replace(/\{(\w)\}/g, (_, k) => (v[k] != null ? v[k] : ''));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------- поиск уника
  // Foulborn-уник (item.mutated) — с приставкой к имени («Нечестивая Бесконечная
  // погоня»): ищем внутри самое длинное известное имя, как в dust.js.
  const foulCache = new Map();
  function foulbornKey(name) {
    if (foulCache.has(name)) return foulCache.get(name);
    let best = null;
    for (const k in DATA.items) {
      const n = k.split('|')[0];
      if (n.length > 3 && n.length < name.length && (!best || n.length > best.length) && name.includes(n)) best = n;
    }
    foulCache.set(name, best);
    return best;
  }

  const searchNames = new Map();
  const queryOf = (url) => { try { return new URL(url, location.href).searchParams.get('query'); } catch { return null; } };

  function lookup(r, queryId) {
    const it = r && r.item;
    // 3 — уник, 9/10 — реликвия (тот же уник).
    if (!it || !(it.frameType === 3 || it.frameType === 9 || it.frameType === 10 || it.rarity === 'Unique')) return null;
    let name = it.name || '';
    if (!name && it.identified === false) name = (queryId && searchNames.get(queryId)) || '';
    if (!name) return null;
    const base = it.baseType || it.typeLine;
    let key = DATA.items[name + '|' + base] ? name + '|' + base : name;
    if (!DATA.items[key] && it.mutated) {
      const k = foulbornKey(name);
      if (k) key = DATA.items[k + '|' + base] ? k + '|' + base : k;
    }
    const entry = DATA.items[key];
    const foul = !!it.mutated;
    const vest = !!it.vestigial;
    const relic = it.frameType === 9 || it.frameType === 10;
    // Особые версии берутся не там, где обычный уник: вырожденная — Легион, фольговая —
    // Хранилище реликвий, нечестивая — механика Разлома.
    const special = DATA.special && (vest ? DATA.src[DATA.special.v] : relic ? DATA.src[DATA.special.r]
      : foul ? DATA.src[DATA.special.f] : null);
    if (!entry) return special ? { tier: null, src: special, cards: [] } : null;
    // Гадальные карты, из которых собирается уник (слева в шапке).
    // Нечестивый (Foulborn) лот — только карты с нечестивой наградой (f), обычный — все остальные:
    // и именные, и случайные дают обычную версию.
    // Реликвия (frameType 9/10, фольга) и вырожденный уник (Vestigial, из Легиона) с карт не
    // выходят — карты дают обычный уник.
    const cards = relic || vest ? [] :((DATA.cards && DATA.cards[key]) || []).map((i) => DATA.cardTab[i]).filter((c) => c[2].includes('f') === foul);
    const tier = entry[0] >= 0 ? entry[0] : null;
    let src = entry.length > 1 && DATA.src[entry[1]] ? DATA.src[entry[1]] : null;
    // Источник зависит от версии босса, а её видно по лоту: Watcher's Eye — по уровню
    // предмета (85 обычный Древний, 86 убер, 87 убер-убер), Triumvirate Authority — по числу
    // явных свойств (3 + 1 у Атзири, 4 + 1 у убер-Атзири). Не подошло — общая подпись.
    if (Array.isArray(entry[2])) {
      const [by, ...cases] = entry[2];
      const v = by === 'i' ? Number(it.ilvl) : (it.explicitMods || []).length;
      const hit = cases.find((c) => c[0] === v);
      if (hit && DATA.src[hit[1]]) src = DATA.src[hit[1]];
    }
    if (special) src = special;
    if (tier == null && !src && !cards.length) return null;
    return { tier, src, cards };
  }

  // --------------------------------------------------------------- данные
  const recs = new Map(); // id лота → { tier, src }
  function onFetch(url, data) {
    const queryId = queryOf(url);
    for (const r of (data && data.result) || []) {
      if (!r || !r.id) continue;
      const rec = lookup(r, queryId);
      if (rec) recs.set(r.id, rec);
      else recs.delete(r.id);
    }
    schedule();
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.__ptb !== 1) return;
    const { kind, url, data } = ev.data;
    if (kind === 'fetch') onFetch(url, data);
    else if (kind === 'search' && data && data.id && typeof ev.data.name === 'string' && ev.data.name) searchNames.set(data.id, ev.data.name);
  });

  // ------------------------------------------------------------ отрисовка
  function view(rec) {
    const lines = [];
    if (rec.tier != null) lines.push(fmt(L.tier, { t: rec.tier }));
    if (rec.src) lines.push(...rec.src[1].split('\n'));
    // Две строки как у шапки: сверху тир (или пусто), снизу — где падает.
    const t = `<span class="ptb-tier-t${rec.tier != null ? ' ptb-t' + rec.tier : ''}">${rec.tier != null ? 'T' + rec.tier : ''}</span>`;
    const s = rec.src ? `<span class="ptb-tier-s">${esc(rec.src[0])}</span>` : '';
    return { key: [rec.tier, rec.src ? rec.src[0] : ''].join('|'), title: lines.join('\n'), html: t + s };
  }

  // Слева в шапке, по строке базы — значки гадальных карт: маленькая карта цветом шапки и
  // размер колоды. Звёздочки (решение Евгена 23.11): серая — случайная награда (уник может и не
  // выпасть), красная — предмет приходит осквернённым, фиолетовая — нечестивая (Foulborn) версия.
  // Свой уровень предмета или качество — без звёздочки, в подсказке. По наведению — что за карта.
  const L_CARD = DATA.lang === 'ru'
    ? { reward: 'Награда: {s}', n: '{n} карт в колоде' }
    : { reward: 'Reward: {s}', n: '{n} cards per set' };
  const MARKS = { r: 'ptb-card-mark--random', c: 'ptb-card-mark--corrupted', f: 'ptb-card-mark--foulborn' };
  const CARD_ICON = '<svg class="ptb-card-ico" width="10" height="13" viewBox="0 0 10 13" aria-hidden="true">'
    + '<rect x=".5" y=".5" width="9" height="12" rx="1.3" fill="#24120a" stroke="rgb(175,96,37)"/>'
    + '<rect x="2.2" y="2.2" width="5.6" height="5" rx=".4" fill="rgb(175,96,37)" opacity=".6"/>'
    + '<path d="M2.4 9.3h5.2M2.4 10.7h3.6" stroke="rgb(175,96,37)" stroke-width=".8"/></svg>';
  function cardsView(rec) {
    if (!rec.cards || !rec.cards.length) return null;
    const html = rec.cards.map(([name, stack, marks, note]) => {
      const title = [`${name} ×${stack}`, fmt(L_CARD.n, { n: stack })];
      if (note) title.push(fmt(L_CARD.reward, { s: note }));
      const sup = [...String(marks || '')].filter((m) => MARKS[m]).map((m) => `<span class="${MARKS[m]}">*</span>`).join('');
      const mark = sup ? `<sup class="ptb-card-mark">${sup}</sup>` : '';
      return `<span class="ptb-card" title="${esc(title.join('\n'))}">${CARD_ICON}<span class="ptb-card-n">${stack}</span>${mark}</span>`;
    }).join('');
    return { key: rec.cards.map((c) => c.join('|')).join(';'), html };
  }

  let styled = false;
  function addStyle() {
    if (styled && document.getElementById('ptb-tier-style')) return;
    styled = true;
    const s = document.createElement('style');
    s.id = 'ptb-tier-style';
    // Шапка сайта (замер 23.11, ru.pathofexile.com): 750 × 54, по краям орнаменты 44 px
    // (значки Foulborn — внутри них), строки имени и базы по 22 px, сверху отступ 5 px,
    // FontinSmallCaps 19 px rgb(175, 96, 37). Надпись — сразу за правым орнаментом, по строкам:
    // тир цветом названия, место — серым, как обычный текст карточки (выбрано на живом трейде).
    s.textContent = `
      .ptb-tier { position: absolute; top: 5px; right: 48px; display: flex; flex-direction: column; align-items: flex-end;
        text-align: right; white-space: nowrap; cursor: auto; user-select: text; }
      .ptb-tier > span { display: block; height: 22px; line-height: 22px; }
      .ptb-tier .ptb-tier-t { font-size: 16px; color: rgb(175, 96, 37); }
      .ptb-tier .ptb-tier-s { font-size: 13px; color: rgb(127, 127, 127); overflow: hidden; text-overflow: ellipsis; }
      .ptb-tier--single .ptb-tier-t:not(:empty) + .ptb-tier-s, .ptb-tier--single .ptb-tier-t:empty { display: none; }
      .ptb-cards { position: absolute; top: 27px; left: 48px; height: 22px; display: flex; align-items: center; gap: 7px;
        white-space: nowrap; font-size: 12px; line-height: 22px; color: rgb(127, 127, 127); cursor: default; }
      .ptb-card { display: inline-flex; align-items: center; position: relative; }
      .ptb-card-ico { display: block; width: 10px; height: 13px; }
      .ptb-card-n { margin-left: 3px; }
      .ptb-card-mark { font-size: 11px; line-height: 1; margin-left: 1px; vertical-align: baseline; position: relative; top: -4px; }
      .ptb-card-mark--random { color: rgb(170, 170, 170); }
      .ptb-card-mark--corrupted { color: rgb(210, 0, 0); }
      .ptb-card-mark--foulborn { color: rgb(170, 90, 235); }
      .ptb-card-more { color: rgb(127, 127, 127); }
    `;
    (document.head || document.documentElement).appendChild(s);
  }

  // Одна копия на вкладку (как в dust.js): работает запущенная последней.
  const ME = Math.random().toString(36).slice(2);
  document.documentElement.setAttribute('data-ptb-tier', ME);
  const isMain = () => document.documentElement.getAttribute('data-ptb-tier') === ME;

  function decorate() {
    if (!recs.size || !isMain()) return;
    addStyle();
    for (const row of document.querySelectorAll('.resultset .row[data-id]')) {
      const rec = recs.get(row.getAttribute('data-id'));
      const head = row.querySelector('.item-popup__header');
      placeCards(row, head, rec);
      let el = row.querySelector('.ptb-tier');
      if (!rec || !head || (rec.tier == null && !rec.src)) { if (el) el.remove(); continue; }
      const v = view(rec);
      // Тот же лот — только перемерить место (шрифт сайта мог догрузиться позже).
      if (el && el.parentNode === head && el.dataset.key === v.key) { fit(head, el); continue; }
      if (!el) { el = document.createElement('div'); el.className = 'ptb-tier'; }
      el.dataset.key = v.key;
      el.title = v.title;
      el.innerHTML = v.html;
      // Неопознанный уник — шапка в одну строку: показываем что-то одно (тир, иначе место).
      el.classList.toggle('ptb-tier--single', head.querySelectorAll('.item-popup__header-line').length < 2);
      if (el.parentNode !== head) head.appendChild(el);
      fit(head, el);
    }
  }

  // Значки карт — слева по строке базы (у неопознанного уника шапка в одну строку — без них).
  function placeCards(row, head, rec) {
    let box = row.querySelector('.ptb-cards');
    const v = rec && head && head.querySelectorAll('.item-popup__header-line').length > 1 ? cardsView(rec) : null;
    if (!v) { if (box) box.remove(); return; }
    if (!(box && box.parentNode === head && box.dataset.key === v.key)) {
      if (!box) { box = document.createElement('div'); box.className = 'ptb-cards'; }
      box.dataset.key = v.key;
      box.innerHTML = v.html + '<span class="ptb-card-more" hidden></span>';
      if (box.parentNode !== head) head.appendChild(box);
    }
    fitCards(head, box);
  }

  // Сколько значков влезает слева от базы (как справа: половина свободного места строки минус
  // отступы). Не влезшие прячем, вместо них «+N» с их названиями в подсказке. Текст «+N» меняем,
  // только если он другой, — чтобы не будить наблюдатель страницы.
  function fitCards(head, box) {
    const line = head.querySelectorAll('.item-popup__header-line')[1];
    const lb = line.getBoundingClientRect();
    if (!lb.width) return;
    range.selectNodeContents(line);
    const space = (lb.width - range.getBoundingClientRect().width) / 2 - (48 - 45) - 10;
    const cards = [...box.querySelectorAll('.ptb-card')];
    const more = box.querySelector('.ptb-card-more');
    cards.forEach((c) => { if (c.style.display) c.style.display = ''; });
    const widths = cards.map((c) => c.getBoundingClientRect().width);
    const GAP = 7, MORE = 24;
    let shown = cards.length, used = widths.reduce((a, w) => a + w, 0) + GAP * (cards.length - 1);
    while (shown > 0 && used + (shown < cards.length ? GAP + MORE : 0) > space) {
      shown--;
      used -= widths[shown] + (shown ? GAP : 0);
    }
    cards.forEach((c, i) => { const d = i < shown ? '' : 'none'; if (c.style.display !== d) c.style.display = d; });
    const rest = cards.length - shown;
    const text = rest ? `+${rest}` : '';
    if (more.textContent !== text) more.textContent = text;
    more.hidden = !rest;
    more.title = cards.slice(shown).map((c) => c.title.split('\n')[0]).join('\n');
  }

  // Не налезать на название: справа от центра свободно (ширина строк − текст) / 2.
  // Подпись «где падает» ужимаем до этого места (многоточие, полностью — в подсказке).
  const range = document.createRange();
  function fit(head, el) {
    const lines = head.querySelectorAll('.item-popup__header-line');
    const src = el.querySelector('.ptb-tier-s');
    if (!lines.length) return;
    const box = lines[0].getBoundingClientRect();
    if (!box.width) return;
    const free = (i) => {
      if (!lines[i]) return box.width / 2;
      range.selectNodeContents(lines[i]);
      return (box.width - range.getBoundingClientRect().width) / 2;
    };
    const gap = 10; // от текста названия
    const right = 48 - 45; // .ptb-tier стоит на 3 px левее края строк
    const tierSpace = free(0) - right - gap;
    const srcSpace = Math.floor(free(lines.length > 1 ? 1 : 0) - right - gap);
    const t = el.querySelector('.ptb-tier-t');
    if (t) t.style.visibility = tierSpace >= 22 ? '' : 'hidden';
    if (!src) return;
    // Не влезает рядом с длинной базой: запасная короткая подпись из таблицы, потом —
    // чуть плотнее буквы (до 10 px), и только потом многоточие (полностью — в подсказке).
    // Замер 23.11 шрифтом сайта: так целиком влезают все лоты на ru и en.
    // Ширину меряем на холсте тем же шрифтом (у сайта: Fontin, кириллица — Verdana),
    // а текст в странице меняем только если он другой — иначе каждая замена будила бы
    // наблюдатель страницы и fit крутился бы по кругу.
    const row = el.closest('.row[data-id]');
    const rec = row && recs.get(row.getAttribute('data-id'));
    const texts = rec && rec.src ? [rec.src[0], rec.src[2]].filter(Boolean) : [src.textContent];
    const cs = getComputedStyle(src);
    ctx.font = `${cs.fontSize} ${cs.fontFamily}`;
    const width = (s) => ctx.measureText(s).width;
    // Полная подпись, если влезает (пусть и чуть плотнее), иначе запасная.
    const text = texts.find((s) => width(s) - srcSpace <= 10) || texts[texts.length - 1];
    if (src.textContent !== text) src.textContent = text;
    const over = Math.ceil(width(text) - srcSpace);
    const ls = over > 0 && over <= 10 ? (-over / Math.max(1, text.length - 1)).toFixed(2) + 'px' : '';
    if (src.style.letterSpacing !== ls) src.style.letterSpacing = ls;
    src.style.maxWidth = Math.max(0, srcSpace) + 'px';
    src.style.visibility = srcSpace >= 40 ? '' : 'hidden';
  }
  const ctx = document.createElement('canvas').getContext('2d');

  let timer = 0;
  let observer = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      if (!isMain()) { if (observer) observer.disconnect(); return; }
      decorate();
    }, 60);
  }
  const watch = () => { observer = new MutationObserver(schedule); observer.observe(document.body, { childList: true, subtree: true }); };
  if (document.body) watch();
  else document.addEventListener('DOMContentLoaded', watch);
})();
