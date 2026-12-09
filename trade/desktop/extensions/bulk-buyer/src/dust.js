// Пыль за распыление уника у Рога (Кингсмарш) — строчка под ценой на карточке
// лота: сколько пыли даст предмет. Только из данных игры и свойств самого
// предмета — никаких запросов (пересчёт «пыль за 1 хаос» по курсу poe.ninja
// был и убран 21.11: чужой источник, курс бывал неверным).
// Работает в изолированном мире content script, рядом с panel.js; данные лотов —
// из тех же ответов API трейда, что пересылает hook.js (своих запросов к трейду нет).
//
// Пыль = база × 125 × (20 − (84 − ilvl)) × (1 + (2·качество + 50·влияния + 50·имплиситы порчи) / 100),
// ilvl считается в пределах 65–84 (с 84 — полная пыль, на 65 и ниже — 5%).
// База — число уника из файлов игры (таблица src/dust/<язык>.js, собирает
// dev/make_dust.py). Формула сходится с живыми цифрами до единицы: Табула ilvl 82 —
// 4 770, ilvl 85 с имплиситом порчи — 7 950.
// Имплисит порчи отличаем от родного по хэшу стата: родные хэши (имплиситы баз
// уника и его собственные) лежат в таблице рядом с числом.
(() => {
  if (window.top !== window) return;
  if (location.pathname.startsWith('/trade2')) return; // распыление есть только в PoE 1
  const DATA = globalThis.PTB_DUST;
  if (!DATA || !DATA.items) return;

  const params = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();

  // Подписи на языке сайта (язык таблицы = поддомен трейда; на стенде — ?ptb-lang=).
  // {n}, {p}, {q} — подстановки. sep — двоеточие после подписи: у французского сайта
  // с пробелом («Prix exact :»), у остальных без.
  const I18N = {
    en: { label: 'Dust', head: 'Thaumaturgic Dust from disenchanting at Rog (Kingsmarch)', unid: 'Unidentified: the unique you searched for', unidBase: 'Unidentified: one of {n} uniques on this base', unidOne: 'Unidentified: the only unique on this base', foul: 'Foulborn: counted as the regular unique', ilvlFull: 'Item level {n}: full dust', ilvl: 'Item level {n}: {p}% of dust (full from 84)', quality: 'Quality {q}%: +{p}%', corrupt: 'Corruption implicit: +{p}%', unsure: 'Not clear if the implicit is from corruption: +0% to +{p}%', influence: 'Influence: +{p}%', q20: 'In brackets — with 20% quality: {n}', locale: 'en-US' },
    ru: { label: 'Пыль', head: 'Тауматургическая пыль за распыление у Рога (Кингсмарш)', unid: 'Не опознан: уник из вашего поиска', unidBase: 'Не опознан: один из уников на этой базе ({n})', unidOne: 'Не опознан: на этой базе один уник', foul: 'Нечестивый: считается как обычный уник', ilvlFull: 'Уровень предмета {n}: пыль полностью', ilvl: 'Уровень предмета {n}: {p}% пыли (полная с 84)', quality: 'Качество {q}%: +{p}%', corrupt: 'Имплисит порчи: +{p}%', unsure: 'Не ясно, от порчи ли имплисит: от +0% до +{p}%', influence: 'Влияние: +{p}%', q20: 'В скобках — с качеством 20%: {n}', locale: 'ru-RU' },
    pt: { label: 'Pó', head: 'Pó Taumatúrgico ao desencantar com Rog (Kingsmarch)', unid: 'Não identificado: o único da sua busca', unidBase: 'Não identificado: um dos {n} únicos desta base', unidOne: 'Não identificado: o único único desta base', foul: 'Foulborn: contado como o único normal', ilvlFull: 'Nível do item {n}: pó total', ilvl: 'Nível do item {n}: {p}% do pó (total a partir de 84)', quality: 'Qualidade {q}%: +{p}%', corrupt: 'Implícito de corrupção: +{p}%', unsure: 'Não está claro se o implícito é de corrupção: de +0% a +{p}%', influence: 'Influência: +{p}%', q20: 'Entre parênteses — com 20% de qualidade: {n}', locale: 'pt-BR' },
    th: { label: 'ผง', head: 'ผง Thaumaturgic จากการสลายไอเท็มกับ Rog (Kingsmarch)', unid: 'ยังไม่ระบุ: ยูนีคที่คุณค้นหา', unidBase: 'ยังไม่ระบุ: เป็นหนึ่งใน {n} ยูนีคของเบสนี้', unidOne: 'ยังไม่ระบุ: เบสนี้มียูนีคเดียว', foul: 'Foulborn: คิดเหมือนยูนีคปกติ', ilvlFull: 'เลเวลไอเท็ม {n}: ได้ผงเต็ม', ilvl: 'เลเวลไอเท็ม {n}: ได้ผง {p}% (เต็มตั้งแต่ 84)', quality: 'คุณภาพ {q}%: +{p}%', corrupt: 'Implicit จากการ Corrupt: +{p}%', unsure: 'ไม่แน่ชัดว่า Implicit มาจากการ Corrupt หรือไม่: +0% ถึง +{p}%', influence: 'Influence: +{p}%', q20: 'ในวงเล็บ — ที่คุณภาพ 20%: {n}', locale: 'th-TH' },
    de: { label: 'Staub', head: 'Thaumaturgischer Staub beim Entzaubern bei Rog (Kingsmarch)', unid: 'Nicht identifiziert: das gesuchte Unikat', unidBase: 'Nicht identifiziert: eines von {n} Unikaten dieser Basis', unidOne: 'Nicht identifiziert: das einzige Unikat dieser Basis', foul: 'Foulborn: wie das normale Unikat gezählt', ilvlFull: 'Gegenstandsstufe {n}: voller Staub', ilvl: 'Gegenstandsstufe {n}: {p}% Staub (voll ab 84)', quality: 'Qualität {q}%: +{p}%', corrupt: 'Verderbnis-Implizit: +{p}%', unsure: 'Unklar, ob das Implizit von der Verderbnis stammt: +0% bis +{p}%', influence: 'Einfluss: +{p}%', q20: 'In Klammern — mit 20% Qualität: {n}', locale: 'de-DE' },
    fr: { label: 'Poussière', sep: ' :', head: 'Poussière thaumaturgique en désenchantant chez Rog (Kingsmarch)', unid: 'Non identifié : l’unique de votre recherche', unidBase: 'Non identifié : un des {n} uniques de cette base', unidOne: 'Non identifié : le seul unique de cette base', foul: 'Foulborn : compté comme l’unique normal', ilvlFull: 'Niveau d’objet {n} : poussière complète', ilvl: 'Niveau d’objet {n} : {p}% de la poussière (complète dès 84)', quality: 'Qualité {q}% : +{p}%', corrupt: 'Implicite de corruption : +{p}%', unsure: 'Pas sûr que l’implicite vienne de la corruption : de +0% à +{p}%', influence: 'Influence : +{p}%', q20: 'Entre parenthèses — avec 20% de qualité : {n}', locale: 'fr-FR' },
    es: { label: 'Polvo', head: 'Polvo taumatúrgico al desencantar con Rog (Kingsmarch)', unid: 'Sin identificar: el único de tu búsqueda', unidBase: 'Sin identificar: uno de los {n} únicos de esta base', unidOne: 'Sin identificar: el único único de esta base', foul: 'Foulborn: se cuenta como el único normal', ilvlFull: 'Nivel de objeto {n}: polvo completo', ilvl: 'Nivel de objeto {n}: {p}% del polvo (completo desde 84)', quality: 'Calidad {q}%: +{p}%', corrupt: 'Implícito de corrupción: +{p}%', unsure: 'No está claro si el implícito es de corrupción: de +0% a +{p}%', influence: 'Influencia: +{p}%', q20: 'Entre paréntesis — con 20% de calidad: {n}', locale: 'es-ES' },
    ja: { label: 'ダスト', head: 'ログ（キングスマーチ）での分解で得られるソーマタージックダスト', unid: '未鑑定: 検索したユニーク', unidBase: '未鑑定: このベースのユニーク {n} 種のどれか', unidOne: '未鑑定: このベースのユニークは 1 種のみ', foul: 'Foulborn: 通常のユニークとして計算', ilvlFull: 'アイテムレベル {n}: ダスト満額', ilvl: 'アイテムレベル {n}: ダスト {p}%（84 以上で満額）', quality: '品質 {q}%: +{p}%', corrupt: 'コラプトのインプリシット: +{p}%', unsure: 'インプリシットがコラプト由来か不明: +0%～+{p}%', influence: 'インフルエンス: +{p}%', q20: '括弧内 — 品質 20% の場合: {n}', locale: 'ja-JP' },
  };
  const L = I18N[params.get('ptb-lang')] || I18N[DATA.lang] || I18N.en;
  const fmt = (s, v) => s.replace(/\{(\w)\}/g, (_, k) => (v[k] != null ? v[k] : ''));
  const num = (n) => Math.round(n).toLocaleString(L.locale);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------- расчёт
  // «implicit.stat_4277795662», бывает и «implicit.effect_3553187279» (Socketed Gems are Supported by…).
  const hashOf = (s) => { const m = String(s || '').match(/(?:stat|effect)_(\d+)/); return m ? Number(m[1]) : null; };
  const firstNum = (s) => { const m = String(s || '').match(/\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(',', '.')) : 0; };

  function qualityOf(it) {
    // type 6 — «Качество» на любом языке сайта.
    for (const p of it.properties || []) if (p && p.type === 6) return firstNum(p.values && p.values[0] && p.values[0][0]);
    return 0;
  }

  // Сколько имплиситов порчи. Строка имплисита — один стат; у гибридного
  // мода (сила и ловкость разом) строк две, но номер мода один — считаем моды.
  function corruptionImplicits(it, native) {
    if (!it.corrupted) return 0;
    const lines = (it.extended && it.extended.hashes && it.extended.hashes.implicit) || [];
    if (Array.isArray(lines) && lines.length) {
      const mods = new Set();
      let loose = 0;
      for (const [id, idx] of lines) {
        const h = hashOf(id);
        if (h != null && native.includes(h)) continue; // родной имплисит базы
        if (Array.isArray(idx) && idx.length) idx.forEach((i) => mods.add(i));
        else loose++;
      }
      return mods.size + loose;
    }
    // Хэшей нет — по самим строкам: объект с хэшем (новый формат) или текст.
    let n = 0;
    for (const m of it.implicitMods || []) {
      const h = m && typeof m === 'object' ? hashOf(m.hash) : null;
      if (h != null ? !native.includes(h) : !native.length) n++;
    }
    return n;
  }

  // Кому можно поднять качество до 20%: броня и щиты (обломки брони), оружие
  // (точильные камни), кольца, амулеты, пояса (катализаторы), фласки (стеклодувные
  // шары). У самоцветов, колчанов и карт — нет. Тип — из пути картинки предмета
  // (от языка сайта не зависит): «2DItems/Armours/BodyArmours/TabulaRasa».
  const QUALITY_KINDS = ['2DItems/Armours/', '2DItems/Weapons/', '2DItems/Rings/', '2DItems/Amulets/', '2DItems/Belts/', '2DItems/Flasks/'];
  function canTakeQuality(it) {
    try {
      const seg = String(it.icon || '').split('/gen/image/')[1].split('/')[0];
      const f = JSON.parse(atob(seg.replace(/-/g, '+').replace(/_/g, '/')))[2].f || '';
      return QUALITY_KINDS.some((k) => f.startsWith(k));
    } catch { return false; }
  }

  // В целых числах: база с двумя знаками → ×100, иначе 2,01 × 125 × 18 даёт
  // 4522,4999… вместо 4522,5 и округление уходит не туда.
  const dustOf = (base, lvl, q, infl, corr) =>
    Math.round(Math.round(base * 100) * 125 * lvl * (100 + 2 * q + 50 * infl + 50 * corr) / 10000);

  // Общее для точного числа и для вилки по базе: уровень, качество, влияние, порча.
  // unsure — синтезированный или «vestigial» уник: у него свои имплиситы (не от
  // базы), и у испорченного не отличить их от имплиситов порчи. Тогда вилка:
  // от «порчи нет» до «все чужие имплиситы — от порчи».
  function factors(it, native) {
    const ilvl = Number(it.ilvl) || 84;
    const corr = corruptionImplicits(it, native);
    return {
      ilvl,
      lvl: 20 - (84 - Math.min(84, Math.max(65, ilvl))),
      q: qualityOf(it),
      infl: Object.values(it.influences || {}).filter(Boolean).length,
      corr,
      unsure: corr > 0 && !!(it.synthesised || it.vestigial),
    };
  }

  // Foulborn-уник (item.mutated) называется с приставкой: «Foulborn The Infinite
  // Pursuit», «Нечестивая Бесконечная погоня» (у русского приставка по роду) —
  // ищем внутри имени самое длинное известное название уника. Считаем как
  // обычный уник: Foulborn — тот же уник с заменёнными свойствами.
  const foulCache = new Map();
  function foulbornKey(name) {
    if (foulCache.has(name)) return foulCache.get(name);
    let best = null;
    for (const k in DATA.items) {
      if (k.length > 3 && k.length < name.length && (!best || k.length > best.length) && name.includes(k)) best = k;
    }
    foulCache.set(name, best);
    return best;
  }

  // Имя уника в запросе поиска, по id выдачи: неопознанный уник приходит без
  // имени, но если искали по имени — это он и есть.
  const searchNames = new Map();
  const queryOf = (url) => { try { return new URL(url, location.href).searchParams.get('query'); } catch { return null; } };

  function compute(r, queryId) {
    const it = r && r.item;
    // 3 — уник, 9/10 — реликвия (фольговый уник, isRelic) — тот же уник.
    if (!it || !(it.frameType === 3 || it.frameType === 9 || it.frameType === 10 || it.rarity === 'Unique')) return null;
    let name = it.name || '';
    let unid = false;
    if (!name && it.identified === false) {
      name = (queryId && searchNames.get(queryId)) || '';
      unid = !!name;
      if (!name) return computeByBase(it);
    }
    if (!name) return null;
    // Одно имя у двух разных уников (бывает в переводе) — запись «имя|база».
    let entry = DATA.items[name + '|' + (it.baseType || it.typeLine)];
    if (entry == null) entry = DATA.items[name];
    let foul = false;
    if (entry == null && it.mutated) {
      const k = foulbornKey(name);
      if (k) { entry = DATA.items[k]; foul = true; }
    }
    if (entry == null) return null; // не распыляется (идолы) или новый уник, которого ещё нет в таблице
    const base = Array.isArray(entry) ? entry[0] : entry;
    const f = factors(it, Array.isArray(entry) ? entry.slice(1) : []);
    if (f.unsure) {
      return { ...f, dust: dustOf(base, f.lvl, f.q, f.infl, 0), dustMax: dustOf(base, f.lvl, f.q, f.infl, f.corr), q20: 0, foul, unid };
    }
    const dust = dustOf(base, f.lvl, f.q, f.infl, f.corr);
    // Сколько будет с качеством 20% — в скобках рядом. Испорченному и
    // отражённому качество не поменять, у кого уже 20% и больше — не нужно.
    const q20 = !it.corrupted && !it.duplicated && f.q < 20 && canTakeQuality(it) ? dustOf(base, f.lvl, 20, f.infl, f.corr) : 0;
    return { ...f, dust, dustMax: 0, q20, foul, unid };
  }

  // Неопознанный уник без имени в поиске (искали по базе или категории): трейд
  // даёт только базу. Считаем по всем уникам на этой базе — вилка «от … до …»;
  // если уник на базе один, это точное число. Уник-карты (база «Map (Tier 16)»)
  // в таблице баз нет: под неё подходят все уник-карты, вилка была бы бессмысленной.
  function computeByBase(it) {
    const b = DATA.bases && DATA.bases[it.baseType || it.typeLine];
    if (!b) return null;
    const [count, vmin, vmax] = b;
    const f = factors(it, b.slice(3));
    const exact = !(vmax > vmin);
    // Скобки «с качеством 20%» — только у точного числа; у вилки строка и так длинная.
    const q20 = exact && !it.corrupted && !it.duplicated && f.q < 20 && canTakeQuality(it) ? dustOf(vmin, f.lvl, 20, f.infl, f.corr) : 0;
    if (f.unsure) {
      return { ...f, count, byBase: true, q20: 0, dust: dustOf(vmin, f.lvl, f.q, f.infl, 0), dustMax: dustOf(vmax, f.lvl, f.q, f.infl, f.corr) };
    }
    return {
      ...f, count, byBase: true, q20,
      dust: dustOf(vmin, f.lvl, f.q, f.infl, f.corr),
      dustMax: exact ? 0 : dustOf(vmax, f.lvl, f.q, f.infl, f.corr),
    };
  }

  // --------------------------------------------------------------- данные
  const recs = new Map(); // id лота → расчёт; живёт всю вкладку (id лота постоянный)
  function onFetch(url, data) {
    const queryId = queryOf(url);
    for (const r of (data && data.result) || []) {
      if (!r || !r.id) continue;
      const rec = compute(r, queryId);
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
  // Вид: строка под рамкой цены — как родная строка сайта «Комиссия: ● 5,760»
  // (тот же шрифт, цвет, отступ):   Пыль: ✦ 219 (306)
  // В скобках — сколько будет с качеством 20% (нет скобок — поднять нельзя или
  // уже 20%). Подробности (уровень, качество, порча) — по наведению.

  // Значок пыли — свой, нарисован здесь же (у игры это ресурс Кингсмарша, а не
  // предмет: открытой картинки нет). Голубой кристалл с искрами.
  const DUST_ICON = '<svg class="ptb-dust-ico" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">'
    + '<path d="M10 1.6 14.2 7.4 10 18.4 5.8 7.4Z" fill="#7f9df5"/>'
    + '<path d="M10 1.6 14.2 7.4 10 18.4Z" fill="#5a73d6"/>'
    + '<path d="M10 1.6 14.2 7.4H5.8Z" fill="#d9e5ff"/>'
    + '<path d="M10 1.6 12 7.4H8Z" fill="#fff" opacity=".7"/>'
    + '<path d="M3.4 12.2 4.6 13.4 3.4 14.6 2.2 13.4Z" fill="#b8cbff"/>'
    + '<path d="M16.4 10.4 17.4 11.4 16.4 12.4 15.4 11.4Z" fill="#b8cbff"/>'
    + '<circle cx="16" cy="4" r=".9" fill="#e4ecff"/></svg>';

  function view(rec) {
    const lines = [L.head];
    if (rec.foul) lines.push(L.foul);
    if (rec.unid) lines.push(L.unid);
    if (rec.byBase) lines.push(rec.count > 1 ? fmt(L.unidBase, { n: rec.count }) : L.unidOne);
    lines.push(rec.lvl >= 20 ? fmt(L.ilvlFull, { n: rec.ilvl }) : fmt(L.ilvl, { n: rec.ilvl, p: rec.lvl * 5 }));
    if (rec.q > 0) lines.push(fmt(L.quality, { q: rec.q, p: rec.q * 2 }));
    if (rec.corr > 0) lines.push(fmt(rec.unsure ? L.unsure : L.corrupt, { p: rec.corr * 50 }));
    if (rec.infl > 0) lines.push(fmt(L.influence, { p: rec.infl * 50 }));
    if (rec.q20) lines.push(fmt(L.q20, { n: num(rec.q20) }));
    const amount = rec.dustMax ? `${num(rec.dust)}–${num(rec.dustMax)}` : num(rec.dust);
    const q20 = rec.q20 ? `<span class="ptb-q20">(${num(rec.q20)})</span>` : '';
    return {
      key: [rec.dust, rec.dustMax || '', rec.q20 || ''].join('|'),
      title: lines.join('\n'),
      html: `<span class="ptb-label">${esc(L.label)}${L.sep || ':'}</span>&nbsp;${DUST_ICON}&nbsp;<span class="ptb-amt">${amount}</span>${q20}`,
    };
  }

  let styled = false;
  function addStyle() {
    if (styled && document.getElementById('ptb-dust-style')) return;
    styled = true;
    const s = document.createElement('style');
    s.id = 'ptb-dust-style';
    // Как строка «Комиссия» у сайта (замер 21.11): блок, сверху 8 px, шрифт и
    // цвет наследуем от блока цены (FontinSmallcaps 15,6 px, #a38d6d), значок —
    // inline-block по середине строки. Ничего не грузим.
    s.textContent = `
      .ptb-dust { display: block; padding-top: 8px; text-align: center; line-height: 20px; color: #a38d6d; cursor: help; white-space: nowrap; }
      .ptb-dust .ptb-amt { color: #a38d6d; }
      .ptb-dust .ptb-q20 { margin-left: 5px; color: #a38d6d; }
      .ptb-dust .ptb-dust-ico { display: inline-block; width: 18px; height: 18px; vertical-align: middle; margin-top: -3px;
        filter: drop-shadow(0 0 3px rgba(127, 157, 245, .55)); }
    `;
    (document.head || document.documentElement).appendChild(s);
  }

  // Работает одна копия на вкладку: если в странице окажется ещё одна (тест,
  // перезагрузка расширения), строчки не перетягиваются — главная та, что
  // запущена последней, прошлая замолкает.
  const ME = Math.random().toString(36).slice(2);
  document.documentElement.setAttribute('data-ptb-dust', ME);
  const isMain = () => document.documentElement.getAttribute('data-ptb-dust') === ME;

  function decorate() {
    if (!recs.size || !isMain()) return;
    addStyle();
    for (const row of document.querySelectorAll('.resultset .row[data-id]')) {
      const rec = recs.get(row.getAttribute('data-id'));
      let el = row.querySelector('.ptb-dust');
      if (!rec) { if (el) el.remove(); continue; }
      const price = row.querySelector('.right .price') || row.querySelector('.price');
      if (!price) continue;
      const v = view(rec);
      if (el && el.parentNode === price && el.dataset.key === v.key) continue;
      if (!el) { el = document.createElement('div'); el.className = 'ptb-dust'; }
      el.dataset.key = v.key;
      el.title = v.title;
      el.innerHTML = v.html;
      if (el.parentNode !== price) price.appendChild(el);
    }
  }

  // Сайт перерисовывает карточки сам (новая выдача, ↻ на лоте, догрузка):
  // следим за страницей и возвращаем строчку, если её смыло. Своё добавление
  // даёт ещё один проход вхолостую — ключ тот же, ничего не меняется.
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
