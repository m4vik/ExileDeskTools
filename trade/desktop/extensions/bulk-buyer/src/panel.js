// Панель PoE Bulk Buyer. Работает в изолированном мире content script.
// Данные получает от hook.js (ответы API трейда), группирует лоты по аккаунту
// продавца. От языка сайта не зависит: аккаунт, цена и код валюты приходят
// в JSON одинаково на всех языках; подписи панели — на языке сайта.
//
// Вид: все продавцы, сверху те, у кого больше всего лотов, одна строка на продавца —
//   ник  ×4  5–67 [валюта]  купить
// Продавцов, у которых купить нельзя (не в сети и без мгновенного выкупа),
// в списке нет. Клик по строке раскрывает все лоты продавца по ценам;
// клик по строке цены прокручивает страницу к этому лоту.
// После «купить» кнопка показывает, чем кончилось: ждём ответа сайта (точки) →
// зелёная ✓ (отправлено, строка помечена — с этим продавцом уже связывались;
// нажать ещё раз — повторить), жёлтая (предмет нарасхват — нажать ещё раз),
// красная (ошибка; текст ошибки — по наведению). Ответ берём из запроса сайта
// /api/trade/whisper, не из текста его всплывашек, поэтому язык сайта не важен.
// Повтор — как сделал бы человек: «Обновить» (↻) на лоте, потом кнопка сайта.
// Токен кнопки живёт 5 минут, а после ошибки «Item has changed» сервер старый
// токен не примет никогда — свежий даёт только обновление лота.
(() => {
  // Только в самой вкладке трейда, не во фреймах внутри неё.
  if (window.top !== window) return;
  const params = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();

  // ---------------------------------------------------------------------------
  // Поиск кнопок на карточке лота. Карточка ищется по [data-id="<id лота>"].
  // Проверено на живом трейде: карточка — .resultset > .row[data-id], кнопка —
  // button.direct-btn: «Отправиться в убежище» (мгновенный выкуп) или
  // «Личное сообщение». Рядом «Игнорировать игрока» (.ignore-btn) — её и прочие
  // служебные кнопки не жмём никогда (NEVER_CLICK).
  const BUY_SELECTORS = {
    instant: ['button.direct-btn', 'button[class*="hideout"]', 'button[class*="travel"]'],
    whisper: ['button.direct-btn', 'button.whisper-btn'],
    fallback: ['.btns .btn-group button'],
  };
  const NEVER_CLICK = '.ignore-btn, .refresh, .copy, .searchBy, [class*="ignore"], [class*="report"]';
  // «Обновить» (↻) слева на карточке: сайт заново загружает лот, получает свежий
  // токен и снова включает свою кнопку (так у сайта устроен повтор). Пока лот
  // обновляется, у карточки класс .refreshing; лот, который сайт погасил после
  // ошибки «Refresh required», — .gone (кнопки скрыты). Проверено 19.11.
  const REFRESH_SELECTOR = 'button.refresh';
  // ---------------------------------------------------------------------------


  const API = location.pathname.startsWith('/trade2') ? '/api/trade2' : '/api/trade';
  const CDN = 'https://web.poecdn.com';
  const SETTINGS_KEY = 'ptb-settings';
  const STATIC_KEY = 'ptb-static' + API;

  // ------------------------------------------------------------------ язык
  // Язык сайта: <html lang>, иначе поддомен (ru., de., …). На стенде можно
  // подменить: preview.html?ptb-lang=en.
  // sent / whispered — подсказка у ✓ (телепорт / личное сообщение), demand —
  // предмет нарасхват, noResponse / failed — когда сайт не прислал текст ошибки.
  // gone — лот пропал при обновлении (купили / сняли), refreshFailed — сайт не
  // обновил лот; size / sizeReset — подсказки у поля масштаба панели.
  const I18N = {
    en: { title: 'PoE Bulk Buyer', buy: 'Buy', empty: 'No sellers to buy from yet', copied: 'Whisper copied — paste it in game chat', noButton: 'Buy button not found', sent: 'Teleport request sent · press again to repeat', whispered: 'Whisper sent', demand: 'Item is in demand — press again to teleport anyway', noResponse: 'No response from the site', failed: 'Request failed', gone: 'Listing is no longer available — sold or removed', refreshFailed: 'Could not refresh the listing — press again', size: 'Panel size — click and type a percent', sizeReset: 'Reset to 100%', locale: 'en-US' },
    ru: { title: 'PoE Bulk Buyer', buy: 'Купить', empty: 'Пока купить не у кого', copied: 'Сообщение скопировано — вставь в чат игры', noButton: 'Не нашёл кнопку покупки', sent: 'Запрос на телепорт отправлен · нажми, чтобы повторить', whispered: 'Сообщение отправлено', demand: 'Предмет нарасхват — нажми ещё раз, чтобы всё равно телепортироваться', noResponse: 'Сайт не ответил', failed: 'Запрос не прошёл', gone: 'Лот больше не продаётся — купили или сняли', refreshFailed: 'Не удалось обновить лот — нажми ещё раз', size: 'Размер панели — нажми и впиши процент', sizeReset: 'Вернуть 100%', locale: 'ru-RU' },
    pt: { title: 'PoE Bulk Buyer', buy: 'Comprar', empty: 'Ainda não há vendedores disponíveis', copied: 'Mensagem copiada — cole no chat do jogo', noButton: 'Botão de compra não encontrado', sent: 'Pedido de teleporte enviado · clique de novo para repetir', whispered: 'Mensagem enviada', demand: 'Item muito procurado — clique de novo para teleportar mesmo assim', noResponse: 'O site não respondeu', failed: 'A solicitação falhou', gone: 'O anúncio não está mais disponível — vendido ou removido', refreshFailed: 'Não foi possível atualizar o anúncio — clique de novo', size: 'Tamanho do painel — clique e digite a porcentagem', sizeReset: 'Voltar para 100%', locale: 'pt-BR' },
    th: { title: 'PoE Bulk Buyer', buy: 'ซื้อ', empty: 'ยังไม่มีผู้ขายที่ซื้อได้', copied: 'คัดลอกข้อความแล้ว — วางในแชทเกม', noButton: 'ไม่พบปุ่มซื้อ', sent: 'ส่งคำขอเทเลพอร์ตแล้ว · กดอีกครั้งเพื่อส่งซ้ำ', whispered: 'ส่งข้อความแล้ว', demand: 'ไอเท็มนี้มีคนต้องการมาก — กดอีกครั้งเพื่อเทเลพอร์ตอยู่ดี', noResponse: 'เว็บไซต์ไม่ตอบสนอง', failed: 'คำขอล้มเหลว', gone: 'รายการนี้ไม่มีแล้ว — ขายไปแล้วหรือถูกนำออก', refreshFailed: 'รีเฟรชรายการไม่สำเร็จ — กดอีกครั้ง', size: 'ขนาดแผง — คลิกแล้วพิมพ์เปอร์เซ็นต์', sizeReset: 'กลับเป็น 100%', locale: 'th-TH' },
    de: { title: 'PoE Bulk Buyer', buy: 'Kaufen', empty: 'Noch keine Verkäufer verfügbar', copied: 'Nachricht kopiert — im Spielchat einfügen', noButton: 'Kaufen-Knopf nicht gefunden', sent: 'Teleport-Anfrage gesendet · erneut drücken zum Wiederholen', whispered: 'Nachricht gesendet', demand: 'Gegenstand ist gefragt — erneut drücken, um trotzdem zu teleportieren', noResponse: 'Keine Antwort von der Seite', failed: 'Anfrage fehlgeschlagen', gone: 'Angebot nicht mehr verfügbar — verkauft oder entfernt', refreshFailed: 'Angebot konnte nicht aktualisiert werden — erneut drücken', size: 'Größe des Panels — klicken und Prozent eingeben', sizeReset: 'Auf 100 % zurücksetzen', locale: 'de-DE' },
    fr: { title: 'PoE Bulk Buyer', buy: 'Acheter', empty: 'Aucun vendeur disponible pour l’instant', copied: 'Message copié — collez-le dans le chat du jeu', noButton: 'Bouton d’achat introuvable', sent: 'Demande de téléportation envoyée · appuyez encore pour recommencer', whispered: 'Message envoyé', demand: 'Objet très demandé — appuyez encore pour vous téléporter quand même', noResponse: 'Le site ne répond pas', failed: 'La requête a échoué', gone: 'L’annonce n’est plus disponible — vendue ou retirée', refreshFailed: 'Impossible d’actualiser l’annonce — appuyez encore', size: 'Taille du panneau — cliquez et saisissez un pourcentage', sizeReset: 'Revenir à 100 %', locale: 'fr-FR' },
    es: { title: 'PoE Bulk Buyer', buy: 'Comprar', empty: 'Aún no hay vendedores disponibles', copied: 'Mensaje copiado — pégalo en el chat del juego', noButton: 'No se encontró el botón de compra', sent: 'Solicitud de teletransporte enviada · pulsa otra vez para repetir', whispered: 'Mensaje enviado', demand: 'Objeto muy solicitado — pulsa otra vez para teletransportarte de todos modos', noResponse: 'El sitio no responde', failed: 'La solicitud falló', gone: 'El anuncio ya no está disponible — vendido o retirado', refreshFailed: 'No se pudo actualizar el anuncio — pulsa otra vez', size: 'Tamaño del panel — haz clic y escribe un porcentaje', sizeReset: 'Volver al 100 %', locale: 'es-ES' },
    ja: { title: 'PoE Bulk Buyer', buy: '購入', empty: 'まだ購入できる出品者がいません', copied: 'メッセージをコピーしました — ゲームのチャットに貼り付けてください', noButton: '購入ボタンが見つかりません', sent: 'テレポートをリクエストしました · もう一度押すと再送します', whispered: 'メッセージを送信しました', demand: '需要の高いアイテムです — もう一度押すとテレポートします', noResponse: 'サイトから応答がありません', failed: 'リクエストに失敗しました', gone: 'この出品はもうありません — 売れたか取り下げられました', refreshFailed: '出品を更新できませんでした — もう一度押してください', size: 'パネルのサイズ — クリックしてパーセントを入力', sizeReset: '100% に戻す', locale: 'ja-JP' },
  };
  const SUBDOMAIN_LANG = { www: 'en', ru: 'ru', br: 'pt', th: 'th', de: 'de', fr: 'fr', es: 'es', jp: 'ja' };
  let langCache = null;
  let langCodeCache = 'en';
  function t() {
    if (langCache) return langCache;
    let code = params.get('ptb-lang') || '';
    if (!code && document.documentElement) code = (document.documentElement.lang || '').slice(0, 2).toLowerCase();
    if (!I18N[code]) code = SUBDOMAIN_LANG[location.hostname.split('.')[0]] || 'en';
    langCodeCache = I18N[code] ? code : 'en';
    langCache = I18N[code] || I18N.en;
    return langCache;
  }

  // Кнопка ORIGINAL под формой поиска (src/original.js) и её набор (src/original-data.js).
  // Есть на трейде PoE1 и PoE2 (с 0.8.0) на всех 8 языках — там и пункт в меню настроек.
  // У PoE2 свой набор полей (src/original-data.js выбирает его по адресу) и своё место в
  // настройках: orig — PoE1, orig2 — PoE2, чтобы выбор в одной игре не стирал другую.
  const ORIG = globalThis.__pbbOriginal || null;
  const origLabels = () => { t(); return ORIG ? ORIG.LABELS[langCodeCache] || null : null; };
  const ORIG_KEY = API === '/api/trade2' ? 'orig2' : 'orig';
  const OTHER_ORIG_KEY = ORIG_KEY === 'orig2' ? 'orig' : 'orig2';
  let otherOrig = null; // набор другой игры — храним как есть

  // Подписи валют на случай, если справочник сайта не загрузился (только ru;
  // на других языках — код валюты). Обычно вместо подписи — иконка с сайта.
  const CURRENCY_FALLBACK_RU = {
    chaos: 'хаос', divine: 'божеств.', exalted: 'возвыш.', mirror: 'зеркало', alch: 'алхимия',
    alt: 'перемены', fusing: 'соединение', chance: 'шанс', vaal: 'ваал', regal: 'царская',
    gcp: 'призма', scour: 'очищение', annul: 'отмена', jewellers: 'ювелирка', chrome: 'цветность',
    // PoE2
    aug: 'усиление', transmute: 'превращение',
  };

  // ---------------------------------------------------------------- настройки
  // collapsed — панель свёрнута; scale — масштаб панели в процентах (по умолчанию 100);
  // orig — набор кнопки ORIGINAL: только отличия от умолчания ({ corrupted: 'yes', … },
  // см. src/original-data.js).
  const settings = { collapsed: false, scale: 100, orig: null };
  const storage = globalThis.chrome && chrome.storage && chrome.storage.local;
  const SCALE_MIN = 50;
  const SCALE_MAX = 200;
  const SCALE_STEP = 10;
  const clampScale = (n) => {
    const v = Number(n);
    if (n == null || n === '' || !Number.isFinite(v)) return 100; // нет значения — 100%
    return Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(v)));
  };

  // Сохранённые настройки → settings: набор ORIGINAL этой игры — в settings.orig, другой — в otherOrig.
  function readStored(stored) {
    settings.collapsed = !!stored.collapsed;
    settings.scale = stored.scale;
    settings.orig = stored[ORIG_KEY] || null;
    otherOrig = stored[OTHER_ORIG_KEY] || null;
  }

  function loadSettings() {
    try {
      if (storage) {
        storage.get(SETTINGS_KEY, (v) => {
          readStored((v && v[SETTINGS_KEY]) || {});
          settings.scale = clampScale(settings.scale);
          expectedOrig = JSON.stringify(settings.orig || null);
          applyScale();
          publishOriginal();
          scheduleRender();
        });
        // Набор ORIGINAL поменяли в другой вкладке трейда — здесь тоже. Chrome присылает и
        // эхо своих же записей: их пропускаем (иначе меню перерисуется и погасит подсветку,
        // а эхо старой записи после быстрого второго клика вернуло бы прошлый выбор).
        if (chrome.storage.onChanged) {
          chrome.storage.onChanged.addListener((changes, area) => {
            const c = area === 'local' && changes[SETTINGS_KEY];
            if (!c || !c.newValue) return;
            otherOrig = c.newValue[OTHER_ORIG_KEY] || null;
            const v = JSON.stringify(c.newValue[ORIG_KEY] || null);
            const own = ownWrites.indexOf(v);
            if (own >= 0) { ownWrites.splice(0, own + 1); return; }
            expectedOrig = v;
            // Поменялось не это поле (другая вкладка свернула панель) — набор прежний.
            if (v === JSON.stringify(settings.orig || null)) return;
            settings.orig = c.newValue[ORIG_KEY] || null;
            publishOriginal();
            if (menuOpen) renderMenu();
          });
        }
      } else {
        readStored(JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
        settings.scale = clampScale(settings.scale);
        publishOriginal();
      }
    } catch { publishOriginal(); /* без сохранённых настроек — значения по умолчанию */ }
  }
  // Набор ORIGINAL — кнопке в мире страницы: атрибутом у <html> (общий DOM двух миров)
  // и событием, чтобы она сразу перекрасилась.
  function publishOriginal() {
    if (!ORIG || !document.documentElement) return;
    const value = JSON.stringify(ORIG.normalize(settings.orig));
    if (document.documentElement.getAttribute('data-pbb-original') !== value) {
      document.documentElement.setAttribute('data-pbb-original', value);
    }
    document.dispatchEvent(new CustomEvent('pbb-original'));
  }
  // Что эта вкладка сама записала в набор ORIGINAL (по порядку) — чтобы узнать эхо.
  // Записываем только смену набора: Chrome шлёт onChanged лишь когда значение в хранилище
  // правда поменялось, и запись того же набора (свернули панель) эха не даст — иначе её
  // след в ownWrites потом проглотил бы такой же набор, присланный другой вкладкой.
  // expectedOrig — какой набор лежит в хранилище, насколько знает эта вкладка.
  const ownWrites = [];
  let expectedOrig = null;
  function saveSettings() {
    const value = { collapsed: settings.collapsed, scale: settings.scale, [ORIG_KEY]: settings.orig, [OTHER_ORIG_KEY]: otherOrig };
    try {
      if (storage) {
        const v = JSON.stringify(settings.orig || null);
        if (v !== expectedOrig) {
          ownWrites.push(v);
          if (ownWrites.length > 20) ownWrites.shift();
          expectedOrig = v;
        }
        storage.set({ [SETTINGS_KEY]: value });
      } else localStorage.setItem(SETTINGS_KEY, JSON.stringify(value));
    } catch { /* не критично */ }
  }

  // ------------------------------------------------------------------- данные
  const state = {
    queryId: null,
    pendingQuery: null, // новый поиск: старый список держим, пока не придут его лоты
    listings: new Map(),
    seq: 0,
    currencies: {},
    findIdx: {},
    expanded: null, // аккаунт продавца, чьи лоты раскрыты
    // Чем кончилась покупка, по id лота: { s: 'busy'|'ok'|'demand'|'err', msg, t }.
    // Живёт всю вкладку и при новом поиске не стирается: id лота постоянный,
    // так что после обновления выдачи видно, с кем уже связывались.
    marks: new Map(),
    // hideout_token / whisper_token → { id лота, direct: 'hideout' | 'whisper' } —
    // по токену из запроса узнаём, чей ответ. Только для текущей выдачи.
    tokens: new Map(),
    // id лота → когда истекает его токен (exp из JWT, секунды). Сайт гасит
    // кнопку по exp раз в 5 с — в этом окне кнопка ещё живая, а токен уже нет.
    exp: new Map(),
    pending: new Map(), // id лота → { at, timer }: нажали «купить», ждём ответа сайта
    // Номера поисков, которые уже сменились новыми: поздний ответ /fetch старого поиска
    // (догрузка шла, когда человек нажал новый поиск) не должен вернуть его лоты в панель.
    oldQueries: new Set(),
  };

  // Токен кнопки — JWT: середина — base64url JSON с exp. Не разобрали — 0
  // (тогда полагаемся только на то, как сайт показывает свою кнопку).
  function tokenExp(token) {
    try {
      const part = String(token).split('.')[1] || '';
      const exp = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))).exp;
      return typeof exp === 'number' ? exp : 0;
    } catch { return 0; }
  }
  // Токен лота истёк или истечёт через пару секунд — нужен свежий (↻).
  const tokenStale = (id) => {
    const exp = state.exp.get(id);
    return !!exp && Date.now() / 1000 > exp - 5;
  };

  function reset(queryId) {
    if (state.queryId && state.queryId !== queryId) state.oldQueries.add(state.queryId);
    state.oldQueries.delete(queryId);
    state.queryId = queryId;
    state.pendingQuery = null;
    state.listings.clear();
    // Токены старой выдачи не нужны (ответ на запрос, ушедший до нового поиска,
    // найдёт своё нажатие через state.pending) — не копим их всю вкладку.
    state.tokens.clear();
    state.exp.clear();
    state.seq = 0;
    state.findIdx = {};
    state.expanded = null;
  }

  function queryIdFromUrl(url) {
    try { return new URL(url, location.href).searchParams.get('query'); } catch { return null; }
  }

  // Название для разбивки лотов: у уникального — его имя, у остальных —
  // базовый тип (у карт это название карты, без случайных свойств).
  function itemName(it) {
    const unique = it.frameType === 3 || it.rarity === 'Unique';
    return (unique && it.name) || it.baseType || it.typeLine || it.name || '';
  }

  function onSearch(data) {
    if (!data || !data.id) return;
    // Прошлый поиск, чьи лоты ещё не пришли, тоже сменился: его поздние /fetch — не наши.
    if (state.pendingQuery && state.pendingQuery !== data.id) state.oldQueries.add(state.pendingQuery);
    // Каждый ответ /search — новая выдача, даже если запрос тот же. Но список
    // не стираем сразу (иначе панель мигнёт): сбросим, когда придут новые лоты.
    if (Array.isArray(data.result) && data.result.length === 0) {
      reset(data.id);
      scheduleRender();
    } else {
      state.pendingQuery = data.id;
      // Тот же поиск снова (номер у одинакового запроса один) — его ответы снова наши.
      state.oldQueries.delete(data.id);
    }
  }

  function onFetch(url, data) {
    const q = queryIdFromUrl(url);
    if (q && q !== state.pendingQuery && state.oldQueries.has(q)) return;
    if (q && (q === state.pendingQuery || q !== state.queryId)) reset(q);
    for (const r of (data && data.result) || []) {
      if (!r || !r.listing || !r.listing.account) continue;
      const l = r.listing;
      if (l.hideout_token) state.tokens.set(l.hideout_token, { id: r.id, direct: 'hideout' });
      if (l.whisper_token) state.tokens.set(l.whisper_token, { id: r.id, direct: 'whisper' });
      // И при обновлении лота (↻) — там приходит его свежий токен.
      if (l.whisper_token || l.hideout_token) state.exp.set(r.id, tokenExp(l.whisper_token || l.hideout_token));
      const a = l.account;
      const p = l.price || null;
      const it = r.item || {};
      const status = a.online ? (a.online.status || 'online') : 'offline';
      const instant = !!l.hideout_token || (!!l.method && l.method !== 'psapi');
      // Лот уже в списке — это его обновление (↻ сайта или наш повтор «Купить»): «Item has
      // changed» обычно значит, что продавец сменил цену. Берём свежие данные, место в
      // списке (seq) оставляем.
      const old = state.listings.get(r.id);
      state.listings.set(r.id, {
        id: r.id,
        seq: old ? old.seq : state.seq++,
        account: a.name,
        char: a.lastCharacterName || '',
        amount: p ? p.amount : null,
        currency: p ? p.currency : null,
        qty: it.stackSize || 1,
        name: itemName(it),
        instant,
        // Мгновенный выкуп работает и когда продавец не в сети: у таких лотов
        // online = null, но на сайте есть «Отправиться в убежище».
        buyable: instant || status !== 'offline',
        whisper: l.whisper || '',
        // Какую кнопку покажет сайт: при whisper_token — «Личное сообщение»,
        // иначе при hideout_token — «Отправиться в убежище».
        direct: l.whisper_token ? 'whisper' : (l.hideout_token ? 'hideout' : null),
      });
    }
    ensureStatic();
    scheduleRender();
  }

  function onStatic(data) {
    const map = {};
    for (const g of (data && data.result) || []) {
      for (const e of g.entries || []) {
        if (!e.id || !e.text) continue;
        map[e.id] = { text: e.text, image: e.image ? (e.image.startsWith('http') ? e.image : CDN + e.image) : null };
      }
    }
    if (!Object.keys(map).length) return;
    state.currencies = map;
    try { sessionStorage.setItem(STATIC_KEY, JSON.stringify(map)); } catch { /* не критично */ }
    scheduleRender();
  }

  // Справочник валют (названия + иконки). Обычно сайт грузит его сам,
  // и hook.js его ловит. Если нет — берём из кэша вкладки или один раз запрашиваем.
  let staticRequested = false;
  function ensureStatic() {
    if (staticRequested || Object.keys(state.currencies).length) return;
    staticRequested = true;
    try {
      const cached = JSON.parse(sessionStorage.getItem(STATIC_KEY) || 'null');
      if (cached) { state.currencies = cached; return; }
    } catch { /* нет кэша */ }
    setTimeout(() => {
      if (Object.keys(state.currencies).length) return;
      fetch(API + '/data/static', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && onStatic(d))
        .catch(() => {});
    }, 2500);
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.__ptb !== 1) return;
    const { kind, url, data } = ev.data;
    if (kind === 'search') onSearch(data);
    else if (kind === 'fetch') onFetch(url, data);
    else if (kind === 'data/static') onStatic(data);
    else if (kind === 'whisper') onWhisper(ev.data);
  });

  // ------------------------------------------------------- итог покупки
  // now — перерисовать сразу, без обычной паузы 60 мс (итог нажатия должен
  // появиться в тот же кадр, что и ответ сайта). Посреди нажатия мыши — нельзя:
  // замена кнопки под курсором съест клик, тогда обычная очередь.
  function setMark(id, mark, now = false) {
    state.marks.set(id, { ...mark, t: Date.now() });
    if (now && !pointerDown) render();
    else scheduleRender();
  }

  // Нажали «купить»: кнопка сразу меняется, чтобы нажатие было видно. Если
  // сайт за 10 с так и не ответил — красная «Сайт не ответил» (поздний ответ
  // всё равно перепишет итог).
  // Ждать могут несколько продавцов сразу (нажали «купить» подряд).
  function startPending(id) {
    const old = state.pending.get(id);
    if (old) clearTimeout(old.timer);
    const timer = setTimeout(() => {
      state.pending.delete(id);
      setMark(id, { s: 'err', msg: t().noResponse });
    }, 10000);
    state.pending.set(id, { at: Date.now(), timer });
    setMark(id, { s: 'busy' }, true);
  }

  // Кнопка сайта выключена: уже отправлено (Teleporting! / Sent!), токен
  // истёк (5 минут, «Item must be refreshed») или сайт погасил лот после
  // ошибки «Item has changed. Refresh required». Сайт в таких случаях ждёт
  // «Обновить» (↻): он заново загружает лот, получает свежий токен и сам
  // снова включает свою кнопку. Делаем ровно это — ↻, дожидаемся живой
  // кнопки и жмём её. Своих запросов не шлём: и обновление, и телепорт — это
  // запросы сайта по его кнопкам. Итог, как обычно, придёт в onWhisper.
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const liveButton = (card, rec) => {
    if (!card || card.classList.contains('gone') || card.classList.contains('refreshing')) return null;
    const btn = findBuyButton(card, rec);
    return btn && !btn.disabled ? btn : null;
  };

  async function refreshThenBuy(rec) {
    const id = rec.id;
    const L = t();
    const prevMark = state.marks.get(id);
    startPending(id);
    // Карточка пропала из-за нового поиска (лота нет в новой выдаче) — это не
    // «лот продан»: тихо возвращаем кнопке прошлый итог.
    const dropSilently = () => {
      const p = state.pending.get(id);
      if (!p) return;
      clearTimeout(p.timer);
      state.pending.delete(id);
      if (prevMark) state.marks.set(id, prevMark);
      else state.marks.delete(id);
      scheduleRender();
    };
    const fail = (msg) => {
      const p = state.pending.get(id);
      if (!p) return; // итог уже пришёл (или «Сайт не ответил»)
      clearTimeout(p.timer);
      state.pending.delete(id);
      setMark(id, { s: 'err', msg }, true);
      toast(msg, 'err', 4500);
    };
    // ↻ сайт пропускает, пока догружает выдачу («Загрузить ещё») — тогда
    // нажимаем ещё раз, всего не больше трёх раз.
    let presses = 0;
    let pressedAt = 0;
    let sawRefreshing = false;
    let settledAt = 0; // когда обновление кончилось, а живой кнопки ещё нет
    const press = () => {
      const card = findCard(id);
      const rb = card && card.querySelector(REFRESH_SELECTOR);
      if (!rb) return false;
      rb.click();
      presses += 1;
      pressedAt = Date.now();
      sawRefreshing = false;
      settledAt = 0;
      return true;
    };
    if (!press()) { fail(L.refreshFailed); return; }
    // Лот обновился: сайт показал .refreshing или пришёл новый токен (hook.js).
    const exp0 = state.exp.get(id);

    for (;;) {
      await sleep(60);
      if (!state.pending.has(id)) return; // ответ пришёл сам или вышли 10 с
      const card = findCard(id);
      if (!card) { if (state.listings.has(id)) fail(L.gone); else dropSilently(); return; }
      if (card.classList.contains('refreshing')) { sawRefreshing = true; continue; }
      // Живую кнопку жмём только после обновления: если она была живой и до ↻
      // (токен вот-вот истечёт), старый токен слать нельзя.
      const btn = (sawRefreshing || state.exp.get(id) !== exp0) && liveButton(card, rec);
      if (btn) {
        // «Скопировать сообщение» запроса не шлёт — итог известен сразу.
        if (btn.matches('.whisper-btn')) {
          const p = state.pending.get(id);
          if (p) { clearTimeout(p.timer); state.pending.delete(id); }
          btn.click();
          setMark(id, { s: 'ok', msg: L.copied }, true);
          return;
        }
        btn.click();
        return;
      }
      const now = Date.now();
      if (!sawRefreshing) {
        // Сайт так и не начал обновлять — наверное, догружал выдачу.
        if (now - pressedAt < 700) continue;
        if (presses < 3 && press()) continue;
        fail(L.refreshFailed);
        return;
      }
      // Обновление кончилось. Свежая кнопка появляется в тот же кадр, но
      // даём сайту немного времени, прежде чем решить, что не вышло.
      if (!settledAt) settledAt = now;
      if (now - settledAt < 400) continue;
      if (card.classList.contains('gone') || !findBuyButton(card, rec)) fail(L.gone);
      else fail(L.refreshFailed);
      return;
    }
  }

  // Ответ сайта на «Отправиться в убежище» / «Личное сообщение». Чей он —
  // по токену из запроса; если токен не узнали — это ответ на наше последнее
  // нажатие. Нажатия прямо на кнопки сайта тоже отмечаются (по токену).
  function onWhisper({ token, status, data }) {
    const known = token ? state.tokens.get(token) : null;
    let id = known ? known.id : null;
    if (!id) {
      // Токен не узнали — отдаём ответ последнему нажатию (если оно свежее).
      let last = null;
      for (const [pid, p] of state.pending) if (!last || p.at > last.at) last = { id: pid, at: p.at };
      if (last && Date.now() - last.at < 15000) id = last.id;
    }
    if (!id) return;
    const p = state.pending.get(id);
    const ours = !!p;
    if (p) { clearTimeout(p.timer); state.pending.delete(id); }

    const L = t();
    const rec = state.listings.get(id);
    const direct = known ? known.direct : (rec && rec.direct);
    let mark;
    if (data && data.error) mark = { s: 'err', msg: data.error.message || L.failed };
    else if (data && data.success === false) mark = { s: 'demand', msg: L.demand };
    else if (status >= 200 && status < 300) mark = { s: 'ok', msg: direct === 'hideout' ? L.sent : L.whispered };
    else mark = { s: 'err', msg: status ? `${L.failed} (${status})` : L.noResponse };
    setMark(id, mark, true);
    // Успех виден по ✓. Ошибку и «нарасхват» дублируем у панели — взгляд
    // сейчас на ней, а всплывашка сайта в другом углу и гаснет за 2 с.
    if (ours && mark.s !== 'ok') toast(mark.msg, mark.s, 4500);
  }

  // Итог по продавцу — последний из итогов по его лотам.
  function sellerMark(g) {
    let last = null;
    for (const it of g.items) {
      const m = state.marks.get(it.id);
      if (m && (!last || m.t > last.t)) last = m;
    }
    return last;
  }

  // -------------------------------------------------------------- группировка
  function groups() {
    const by = new Map();
    for (const rec of state.listings.values()) {
      // Лоты, которые сейчас не купить (продавец не в сети, мгновенного выкупа нет), — не
      // считаем и не показываем: иначе «×N» и место в списке обещали бы больше, чем купит
      // «Купить». Продавец без единого такого лота в список не попадает вовсе.
      if (!rec.buyable) continue;
      let g = by.get(rec.account);
      if (!g) {
        g = { account: rec.account, char: rec.char, items: [], qty: 0, buyable: true, firstSeq: rec.seq };
        by.set(rec.account, g);
      }
      g.items.push(rec);
      g.qty += rec.qty;
      g.firstSeq = Math.min(g.firstSeq, rec.seq);
    }
    const list = [...by.values()];
    for (const g of list) g.items.sort((a, b) => a.seq - b.seq);
    // Сверху — у кого больше всего предметов; при равенстве — кто раньше
    // в выдаче (сайт сортирует по цене, значит дешевле).
    list.sort((a, b) => b.qty - a.qty || b.items.length - a.items.length || a.firstSeq - b.firstSeq);
    return list;
  }

  // Какой лот берёт «купить»: самый дешёвый из тех, что можно купить сейчас.
  const buyTarget = (g) => g.items.find((it) => it.buyable) || g.items[0];

  // ------------------------------------------------------------------- вывод
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtNum = (n) => (typeof n === 'number' ? n.toLocaleString(t().locale, { maximumFractionDigits: 2 }) : String(n));

  function curHtml(id) {
    const c = state.currencies[id];
    if (c && c.image) return `<img class="cur" src="${esc(c.image)}" alt="" width="18" height="18">`;
    const text = (t() === I18N.ru && CURRENCY_FALLBACK_RU[id]) || id || '';
    return `<span class="cur-text">${esc(text)}</span>`;
  }

  // Цена одной строкой: «5–67 [хаос]», а если валюты разные — самая дешёвая и «+».
  function priceCell(items) {
    const priced = items.filter((it) => it.amount != null);
    if (!priced.length) return '<span class="noprice">—</span>';
    const currencies = [...new Set(priced.map((it) => it.currency))];
    if (currencies.length === 1) {
      const amounts = priced.map((it) => it.amount);
      const min = Math.min(...amounts);
      const max = Math.max(...amounts);
      return `<span class="amt">${fmtNum(min)}${max > min ? '–' + fmtNum(max) : ''}</span>${curHtml(currencies[0])}`;
    }
    const first = priced[0];
    return `<span class="amt">${fmtNum(first.amount)}</span>${curHtml(first.currency)}<span class="more">+</span>`;
  }

  // Лоты продавца по строкам «сколько — почём». Одинаковые цены схлопываются:
  // «×12 200» вместо двенадцати строк. Если у продавца разные предметы
  // (например, разные карты) — в строке ещё и название.
  function lotRows(g) {
    const showName = new Set(g.items.map((it) => it.name)).size > 1;
    const rows = new Map();
    for (const it of g.items) {
      const key = `${showName ? it.name : ''}|${it.amount}|${it.currency}`;
      let r = rows.get(key);
      if (!r) {
        r = { key, name: showName ? it.name : '', amount: it.amount, currency: it.currency, qty: 0, ids: [] };
        rows.set(key, r);
      }
      r.qty += it.qty;
      r.ids.push(it.id);
    }
    return [...rows.values()];
  }

  function lotsHtml(g) {
    return `<div class="lots">${lotRows(g).map((r) => `
      <div class="lot" data-acc="${esc(g.account)}" data-key="${esc(r.key)}" data-action="lot">
        <span class="lot-name">${esc(r.name)}</span>
        <span class="count">×${r.qty}</span>
        <span class="price">${r.amount == null ? '<span class="noprice">—</span>' : `<span class="amt">${fmtNum(r.amount)}</span>${curHtml(r.currency)}`}</span>
        <span></span>
      </div>`).join('')}</div>`;
  }

  function sellerHtml(g) {
    const base = String(g.account).split('#')[0];
    const open = state.expanded === g.account;
    // В подсказке — полный аккаунт: ник в строке может обрезаться.
    const title = g.account + (g.char ? ` · ${g.char}` : '');
    const m = sellerMark(g);
    const st = m ? ` is-${m.s}` : '';
    const L = t();
    // Подсказка у кнопки — своя, над панелью (по наведению), поэтому
    // системную (ник из строки) у кнопки с итогом глушим пустым title.
    const tip = m && m.msg ? ` data-msg="${esc(m.msg)}" title=""` : '';
    const label = !m ? esc(L.buy)
      : m.s === 'ok' ? '✓'
      : m.s === 'busy' ? '<span class="dots"><i></i><i></i><i></i></span>'
      : esc(L.buy);
    return `<div class="seller${open ? ' is-open' : ''}${st}" data-acc="${esc(g.account)}" data-action="toggle" title="${esc(title)}">
      <span class="acc">${esc(base)}</span>
      <span class="count">×${g.qty}</span>
      <span class="price">${priceCell(g.items)}</span>
      <button class="buy${st}" data-action="buy" data-state="${m ? m.s : ''}" aria-label="${esc(m && m.msg ? `${L.buy}: ${m.msg}` : L.buy)}"${tip}>${label}</button>
    </div>${open ? lotsHtml(g) : ''}`;
  }

  // На «Оптовом обмене» (/trade/exchange) свои данные — панель там не нужна.
  const onExchangePage = () => /\/exchange(\/|$)/.test(location.pathname);

  let lastHtml = '';
  function render() {
    if (!ensureMounted()) return;
    const show = state.listings.size > 0 && !onExchangePage();
    const display = show ? '' : 'none';
    if (host.style.display !== display) host.style.display = display;
    if (!show) { if (menuOpen) closeMenu(); return; }

    const L = t();
    renderBar();
    let html = '';
    if (!settings.collapsed) {
      const all = groups();
      html = all.length
        ? `<div class="list">${all.map(sellerHtml).join('')}</div>`
        : `<div class="empty">${esc(L.empty)}</div>`;
    }
    // Ничего не поменялось — DOM не трогаем: ни мигания иконок, ни сброса наведения.
    if (html === lastHtml) return;
    lastHtml = html;

    // Перерисовка не должна сбрасывать прокрутку списка: лоты догружаются,
    // пока человек листает панель.
    const prevList = content.querySelector('.list');
    const prevScroll = prevList ? prevList.scrollTop : 0;
    content.innerHTML = html;
    const list = content.querySelector('.list');
    if (list) list.scrollTop = prevScroll;
    // Панель стала выше или ниже (догрузились лоты) — меню над ней не должно уйти за край окна.
    if (menuOpen) fitMenu();
  }

  // Шапка панели не перерисовывается вместе со списком: в ней поле масштаба,
  // и новые лоты, пришедшие посреди ввода, не должны сбрасывать набранное.
  function renderBar() {
    const sign = settings.collapsed ? '+' : '−';
    if (tglEl.textContent !== sign) { tglEl.textContent = sign; tglEl.setAttribute('aria-label', sign); }
    panel.classList.toggle('collapsed', settings.collapsed);
    const isDefault = settings.scale === 100;
    sizeWrap.classList.toggle('is-default', isDefault);
    resetEl.hidden = isDefault;
    if (root.activeElement !== sizeEl) sizeEl.value = settings.scale + '%';
    const O = origLabels();
    gearEl.hidden = !O;
    if (O && gearEl.title !== O.settings) { gearEl.title = O.settings; gearEl.setAttribute('aria-label', O.settings); }
    if (!O && menuOpen) closeMenu();
  }

  // ------------------------------------------------------- меню настроек
  // Шестерёнка в шапке → меню над панелью (панель стоит внизу — открывается вверх).
  // Пункты меню раскрываются по клику; пока пункт один — «Кнопка ORIGINAL»: у каждого
  // поля выбор, как в выпадашках сайта, — Все / Да / Нет. В самой кнопке ORIGINAL
  // настроек нет нарочно (Евген 30.11): тыкнул — сработало, меню случайно не открывается.
  let menuOpen = false;
  let origExpanded = false;
  let menuGlobalBound = false;
  function renderMenu() {
    const O = origLabels();
    if (!menuEl || !O) return;
    const cfg = ORIG.normalize(settings.orig);
    const isDefault = JSON.stringify(cfg) === JSON.stringify(ORIG.defaults());
    let rows = '';
    if (origExpanded) {
      rows = ORIG.FIELDS.map((f) => {
        const label = O.fields[f.key];
        const tip = f.stat ? `${label} (${O.influenceTip})` : label;
        const seg = ORIG.MODES.map((m) => `<button type="button" class="m-${m}${cfg[f.key] === m ? ' is-on' : ''}" data-m="set" data-key="${f.key}" data-mode="${m}" aria-pressed="${cfg[f.key] === m}">${esc(O.modes[m])}</button>`).join('');
        return `<div class="orow${cfg[f.key] === 'any' ? ' is-any' : ''}" data-key="${f.key}"><span class="olabel" title="${esc(tip)}">${esc(label)}</span><span class="seg" role="group" aria-label="${esc(label)}">${seg}</span></div>`;
      }).join('');
      rows = `<div class="orig"><div class="orig-hint">${esc(O.itemHint)}</div>${rows}
        <div class="orig-foot"><button type="button" class="reset" data-m="reset"${isDefault ? ' disabled' : ''}>${esc(O.reset)}</button></div></div>`;
    }
    menuEl.innerHTML = `<div class="menu-head">${esc(O.settings)}</div>
      <button type="button" class="menu-item${origExpanded ? ' is-open' : ''}" data-m="orig" aria-expanded="${origExpanded}"><span class="chev">▸</span>${esc(O.item)}</button>${rows}`;
  }
  // Меню не выше места над панелью — иначе прокрутка внутри меню.
  function fitMenu() {
    const z = settings.scale / 100;
    const top = host.getBoundingClientRect().top;
    menuEl.style.maxHeight = `${Math.max(48, Math.floor((top - 12) / z - 6))}px`;
  }
  function openMenu() {
    if (!origLabels()) return;
    menuOpen = true;
    if (hintOn) hideToast();
    renderMenu();
    menuEl.hidden = false;
    gearEl.classList.add('is-open');
    fitMenu();
  }
  function closeMenu() {
    menuOpen = false;
    if (menuEl) menuEl.hidden = true;
    if (gearEl) gearEl.classList.remove('is-open');
  }
  function bindMenu() {
    gearEl.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (menuOpen) closeMenu(); else openMenu();
    });
    menuEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const b = ev.target.closest('[data-m]');
      if (!b) return;
      ev.preventDefault();
      const what = b.getAttribute('data-m');
      let auto = [];
      if (what === 'orig') origExpanded = !origExpanded;
      else if (what === 'set') {
        // Связанные поля (Осквернённый ↔ Дважды осквернённый) setMode чинит сам.
        const r = ORIG.setMode(settings.orig, b.getAttribute('data-key'), b.getAttribute('data-mode'));
        settings.orig = ORIG.diff(r.cfg);
        auto = r.auto;
        saveSettings();
        publishOriginal();
      } else if (what === 'reset') {
        settings.orig = {};
        saveSettings();
        publishOriginal();
      }
      const scroll = menuEl.scrollTop;
      renderMenu();
      fitMenu();
      menuEl.scrollTop = scroll;
      // Поле, которое поменялось само, — коротко подсветить, чтобы это было видно.
      for (const key of auto) {
        const row = menuEl.querySelector(`.orow[data-key="${key}"]`);
        if (row) row.classList.add('is-flash');
      }
    });
    // Щелчок мимо меню и шестерёнки, Esc — закрыть. На документ и окно — один раз за вкладку:
    // панель может монтироваться заново, а эти обработчики берут текущие menuEl / gearEl.
    if (menuGlobalBound) return;
    menuGlobalBound = true;
    document.addEventListener('pointerdown', (ev) => {
      if (!menuOpen) return;
      const path = ev.composedPath();
      if (path.includes(menuEl) || path.includes(gearEl)) return;
      closeMenu();
    }, true);
    document.addEventListener('keydown', (ev) => {
      if (menuOpen && ev.key === 'Escape') closeMenu();
    }, true);
    window.addEventListener('resize', () => { if (menuOpen) fitMenu(); });
  }

  // ------------------------------------------------------------- масштаб
  // Вся панель вместе с подсказкой над ней: zoom у контейнера. Угол панели
  // остаётся на месте — отступы от края делим на масштаб (zoom их умножает).
  function applyScale() {
    if (!host) return;
    const z = settings.scale / 100;
    host.style.zoom = String(z);
    host.style.setProperty('--z', String(z));
    host.style.left = host.style.bottom = `${(12 / z).toFixed(2)}px`;
    if (menuOpen) fitMenu();
  }

  function setScale(n) {
    const next = clampScale(n);
    if (next !== settings.scale) {
      settings.scale = next;
      saveSettings();
      applyScale();
    }
    renderBar();
  }

  // Поле «100%»: щелчок — вписать число, Enter или уход с поля — применить,
  // Esc — отменить. Стрелки вверх / вниз в поле — ±10%.
  function bindScaleControl() {
    const commit = () => {
      const n = parseInt(String(sizeEl.value).replace(/[^\d]/g, ''), 10);
      setScale(Number.isFinite(n) ? n : settings.scale);
    };
    sizeEl.addEventListener('focus', () => {
      sizeEl.value = String(settings.scale);
      sizeEl.select();
    });
    sizeEl.addEventListener('blur', () => { commit(); sizeEl.value = settings.scale + '%'; });
    sizeEl.addEventListener('keydown', (ev) => {
      ev.stopPropagation(); // горячие клавиши сайта не должны ловить ввод
      if (ev.key === 'Enter') { ev.preventDefault(); sizeEl.blur(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); sizeEl.value = String(settings.scale); sizeEl.blur(); }
      else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setScale(settings.scale + (ev.key === 'ArrowUp' ? SCALE_STEP : -SCALE_STEP));
        sizeEl.value = String(settings.scale);
        sizeEl.select();
      }
    });
    // Колеса мыши нет нарочно: панель растёт вверх, поле уезжает из-под
    // курсора, и следующий щелчок колеса крутил бы уже список.
    resetEl.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      setScale(100);
    });
  }

  // Перерисовка — не чаще раза в 60 мс и не посреди нажатия: если элемент
  // под курсором заменить между mousedown и mouseup, клик не случится.
  // Если кнопку мыши отпустили за окном и pointerup не пришёл — через 1,5 с
  // всё равно перерисуем, чтобы панель не застыла.
  let renderQueued = false;
  let pointerDown = false;
  let pointerDownAt = 0;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(function run() {
      if (pointerDown && Date.now() - pointerDownAt < 1500) { setTimeout(run, 120); return; }
      renderQueued = false;
      render();
    }, 60);
  }

  // Раскрытые лоты должны быть видны целиком — докручиваем список, если они
  // ушли за нижний край (страницу при этом не трогаем).
  function revealExpanded() {
    const list = content && content.querySelector('.list');
    const row = list && list.querySelector('.seller.is-open');
    if (!row) return;
    const next = row.nextElementSibling;
    const lots = next && next.classList.contains('lots') ? next : row;
    const top = row.offsetTop;
    const bottom = lots.offsetTop + lots.offsetHeight;
    if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = Math.min(top, bottom - list.clientHeight);
    else if (top < list.scrollTop) list.scrollTop = top;
  }

  // Сайт трейда — одностраничный: переход на «Оптовый обмен» и обратно
  // не перезагружает страницу. Следим за адресом, чтобы вовремя спрятать панель.
  let lastPath = location.pathname;
  setInterval(() => {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    scheduleRender();
  }, 700);

  // ---------------------------------------------------------- действия
  function findCard(id) {
    try { return document.querySelector(`[data-id="${CSS.escape(id)}"]`); } catch { return null; }
  }

  let pageStyleAdded = false;
  function flash(card) {
    if (!pageStyleAdded) {
      const s = document.createElement('style');
      s.textContent = '.ptb-flash{outline:2px solid #C8A24A!important;outline-offset:-2px;box-shadow:inset 0 0 0 9999px rgba(210,120,47,.10)!important;transition:outline-color .3s}';
      (document.head || document.documentElement).appendChild(s);
      pageStyleAdded = true;
    }
    card.classList.add('ptb-flash');
    setTimeout(() => card.classList.remove('ptb-flash'), 1800);
  }

  function showCard(id) {
    const card = findCard(id);
    if (!card) return null;
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    flash(card);
    return card;
  }

  // Выключенную кнопку тоже находим: так сайт показывает «уже отправлено»
  // (Teleporting! / Whisper sent!), «идёт запрос» или «лот устарел».
  const isVisible = (el) => !!el && el.getClientRects().length > 0;

  function findBuyButton(card, rec) {
    const order = [...(rec.instant ? BUY_SELECTORS.instant : BUY_SELECTORS.whisper), ...BUY_SELECTORS.fallback];
    for (const sel of order) {
      for (const el of card.querySelectorAll(sel)) {
        if (isVisible(el) && !el.matches(NEVER_CLICK)) return el;
      }
    }
    return null;
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* пробуем по-старому */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.documentElement.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  }

  async function onAction(action, el) {
    if (action === 'collapse') { settings.collapsed = !settings.collapsed; saveSettings(); return render(); }

    const owner = el.closest('[data-acc]');
    const acc = owner && owner.getAttribute('data-acc');
    const g = acc && groups().find((x) => x.account === acc);
    if (!g) return;

    if (action === 'toggle') {
      state.expanded = state.expanded === acc ? null : acc;
      render();
      revealExpanded();
      return;
    }

    if (action === 'lot') {
      const key = owner.getAttribute('data-key');
      const row = lotRows(g).find((r) => r.key === key);
      if (!row) return;
      const idxKey = acc + '\n' + key;
      const i = state.findIdx[idxKey] || 0;
      state.findIdx[idxKey] = i + 1;
      showCard(row.ids[i % row.ids.length]);
      return;
    }

    if (action === 'buy') {
      // Одно нажатие — сразу кнопка сайта («Отправиться в убежище» или
      // «Личное сообщение») на самом дешёвом лоте. Страницу не прокручиваем:
      // кнопка жмётся и когда карточка за пределами экрана. Итог — на кнопке
      // панели (onWhisper).
      const L = t();
      const rec = buyTarget(g);
      const mark = state.marks.get(rec.id);
      if (mark && mark.s === 'busy') return; // запрос уже ушёл — второй клик не шлём
      hideToast(); // старая ошибка (может, другого продавца) к этому нажатию не относится
      const card = findCard(rec.id);
      const btn = card && findBuyButton(card, rec);
      // Токен вот-вот истечёт, а сайт ещё не погасил кнопку (проверяет раз в 5 с) —
      // не жмём со старым токеном, сначала ↻ (ниже). «Скопировать» токена не шлёт.
      const fresh = !tokenStale(rec.id) || (!!btn && btn.matches('.whisper-btn'));
      if (btn && !btn.disabled && !card.classList.contains('gone') && fresh) {
        // «Скопировать сообщение» запроса не шлёт — итог известен сразу.
        if (btn.matches('.whisper-btn')) { btn.click(); setMark(rec.id, { s: 'ok', msg: L.copied }); return; }
        startPending(rec.id);
        btn.click();
        return;
      }
      // У сайта идёт свой запрос по этой кнопке (нажали прямо на сайте) —
      // выключена, но не «отправлено» и не «устарел»: ждём его ответа.
      // Класс expired сайт ставит и истёкшему токену, и «нарасхват»; истёкший
      // отличается подсказкой «Item must be refreshed» (у «нарасхват» её нет).
      const timedOut = !!btn && btn.classList.contains('expired') && !!btn.getAttribute('title');
      const inFlight = !!btn && btn.disabled && !btn.classList.contains('active') && !timedOut;
      if (inFlight && !card.classList.contains('gone')) return;
      // Уже отправлено, токен истёк или лот погашен после ошибки — повтор
      // через «Обновить» на лоте, как на самом сайте.
      if (card && card.querySelector(REFRESH_SELECTOR)) { refreshThenBuy(rec); return; }
      if (btn) {
        // ↻ нет (сайт поменял вёрстку) — честно говорим, что кнопка выключена.
        const msg = btn.title || L.refreshFailed;
        setMark(rec.id, { s: 'err', msg });
        toast(msg, 'err');
        return;
      }
      // Кнопки нет — тут без подсказки не понять, что произошло.
      if (rec.whisper && (await copyText(rec.whisper))) { setMark(rec.id, { s: 'ok', msg: L.copied }); toast(L.copied, 'ok'); }
      else { setMark(rec.id, { s: 'err', msg: L.noButton }); toast(L.noButton, 'err'); }
    }
  }

  // ------------------------------------------------------------------ тост
  // Над панелью. kind ('ok' | 'demand' | 'err') красит полоску слева.
  // ms = 0 — не гаснет сам (подсказка по наведению, гасит hideToast).
  let toastTimer = null;
  let hintOn = false; // сейчас показана подсказка по наведению (ms = 0)
  function toast(text, kind = '', ms = 3200) {
    if (!ensureMounted() || !text) return;
    toastEl.textContent = text;
    toastEl.className = `toast show${kind ? ' ' + kind : ''}`;
    clearTimeout(toastTimer);
    hintOn = !ms;
    if (ms) toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    hintOn = false;
    if (toastEl) toastEl.classList.remove('show');
  }

  // ---------------------------------------------------------------- монтаж
  // Шрифты — только системные (Segoe UI на Windows, системный на Mac, Georgia
  // для заголовка). Ничего не грузится ни из интернета, ни с диска расширения,
  // поэтому текст с первого кадра нужного размера и никогда не «перескакивает».

  let host, root, panel, content, toastEl, tglEl, sizeWrap, sizeEl, resetEl, gearEl, menuEl;
  function ensureMounted() {
    if (host && host.isConnected) return true;
    if (!document.documentElement || !document.body) return false;
    lastHtml = '';
    const L = t();
    host = document.createElement('div');
    host.id = 'ptb-host';
    host.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483000;display:none';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS_TEXT}</style>
      <div class="panel">
        <div class="bar">
          <span class="name">${esc(L.title)}</span>
          <span class="size">
            <input class="size-input" type="text" inputmode="numeric" maxlength="4" spellcheck="false" autocomplete="off"
              value="100%" title="${esc(L.size)}" aria-label="${esc(L.size)}">
            <button class="size-reset" type="button" title="${esc(L.sizeReset)}" aria-label="${esc(L.sizeReset)}" hidden>↺</button>
          </span>
          <button class="gear" type="button" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M13.30 6.95 L15.15 7.15 L15.15 8.85 L13.30 9.05 L12.49 11.00 L13.65 12.46 L12.46 13.65 L11.00 12.49 L9.05 13.30 L8.85 15.15 L7.15 15.15 L6.95 13.30 L5.00 12.49 L3.54 13.65 L2.35 12.46 L3.51 11.00 L2.70 9.05 L0.85 8.85 L0.85 7.15 L2.70 6.95 L3.51 5.00 L2.35 3.54 L3.54 2.35 L5.00 3.51 L6.95 2.70 L7.15 0.85 L8.85 0.85 L9.05 2.70 L11.00 3.51 L12.46 2.35 L13.65 3.54 L12.49 5.00Z M10.30 8 A2.3 2.3 0 1 0 5.70 8 A2.3 2.3 0 1 0 10.30 8Z"/></svg></button>
          <button class="tgl" data-action="collapse" aria-label="−">−</button>
        </div>
        <div class="content"></div>
      </div>
      <div class="toast" role="status"></div>
      <div class="menu" role="dialog" hidden></div>`;
    panel = root.querySelector('.panel');
    content = root.querySelector('.content');
    toastEl = root.querySelector('.toast');
    tglEl = root.querySelector('.tgl');
    sizeWrap = root.querySelector('.size');
    sizeEl = root.querySelector('.size-input');
    resetEl = root.querySelector('.size-reset');
    gearEl = root.querySelector('.gear');
    menuEl = root.querySelector('.menu');
    menuOpen = false;
    bindScaleControl();
    bindMenu();
    applyScale();
    panel.addEventListener('click', (ev) => {
      let el = ev.target.closest('[data-action]');
      if (!el || !panel.contains(el)) return;
      // Промах мимо кнопки, но в её колонке (над / под кнопкой, в зазоре до
      // цены) — это покупка у продавца этой строки, а не раскрытие списка.
      if (el.getAttribute('data-action') === 'toggle') {
        const buy = el.querySelector('.buy');
        if (buy && ev.clientX >= buy.getBoundingClientRect().left - 7) el = buy;
      }
      ev.preventDefault();
      ev.stopPropagation();
      onAction(el.getAttribute('data-action'), el);
    });
    // Наведение на кнопку с итогом — его текст над панелью (у ошибки — текст
    // ошибки от сайта). Курсор на чём угодно другом или ушёл с панели —
    // подсказка гаснет (и когда кнопку под курсором заменила перерисовка).
    panel.addEventListener('pointerover', (ev) => {
      const b = ev.target.closest && ev.target.closest('.buy[data-msg]');
      if (b) toast(b.getAttribute('data-msg'), b.getAttribute('data-state'), 0);
      else if (hintOn) hideToast();
    });
    panel.addEventListener('pointerleave', () => { if (hintOn) hideToast(); });
    panel.addEventListener('pointerdown', () => { pointerDown = true; pointerDownAt = Date.now(); });
    const release = () => { pointerDown = false; };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', release);
    document.documentElement.appendChild(host);
    return true;
  }

  // Фирменный стиль d9d9jenya (brand.css), компактно: тёплое свечение
  // уникального предмета в углу, тонкая золотая рамка, мягкие скругления.
  // Ширины колонок фиксированы — новые цены не двигают строки.
  const CSS_TEXT = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel, .menu {
      --ink-3: #2A231C; --unique: #D2782F; --unique-lt: #F0A25A; --unique-dk: #AF6025;
      --gold: #C8A24A; --gold-dk: #8A6A2E; --gem: #1BA29B;
      --parch: #E8DCC0; --parch-dk: #A3947A; --mute: #7A6E5C;
      --f-display: Georgia, "Times New Roman", serif;
      --f-text: "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
    }
    .panel {
      position: relative; width: 340px; overflow: hidden;
      background:
        radial-gradient(130% 80% at 0% 0%, rgba(210, 120, 47, .15), transparent 60%),
        linear-gradient(160deg, #1A1613 0%, #100D0B 55%, #0A0807 100%);
      color: var(--parch);
      border: 1px solid rgba(200, 162, 74, .32);
      border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, .55);
      font: 400 14px/1.25 var(--f-text); font-variant-numeric: tabular-nums;
      animation: ptb-in .15s ease-out;
    }
    /* Появление — мягко, без рывка (только прозрачность, размеры не меняются). */
    @keyframes ptb-in { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .panel { animation: none; } }
    .content { position: relative; }
    button { font: inherit; color: inherit; cursor: pointer; }

    .bar { display: flex; align-items: center; height: 32px; padding: 0 6px 0 11px; }
    /* Название расширения (24.11 Евген: на стриме сразу видно, что за расширение) — без капса,
       чтобы не было вычурно и оставалось место. */
    .name { font: 400 15px/1 var(--f-display); color: var(--unique-lt); letter-spacing: .01em; white-space: nowrap; text-shadow: 0 0 10px rgba(240, 162, 90, .3); }
    .tgl {
      margin-left: auto; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 5px;
      background: transparent; color: var(--gold); font: 400 18px/24px var(--f-text); text-align: center;
    }
    .tgl:hover { background: rgba(200, 162, 74, .14); color: var(--unique-lt); }
    /* Шестерёнка — настройки (меню над панелью), рядом с «−». */
    .gear {
      display: flex; align-items: center; justify-content: center; margin-left: auto;
      width: 24px; height: 24px; padding: 0; border: 0; border-radius: 5px;
      background: transparent; color: var(--gold); opacity: .7;
    }
    .gear[hidden] { display: none; }
    .gear svg { width: 14px; height: 14px; fill: currentColor; }
    .gear:hover, .gear.is-open { opacity: 1; background: rgba(200, 162, 74, .14); color: var(--unique-lt); }
    .gear:not([hidden]) + .tgl { margin-left: 2px; }

    /* Меню настроек: как панель, над ней. Ширина — по самой длинной строке (на es/th/de
       слова длиннее), не уже панели и не шире 460 px; дальше — многоточие. */
    .menu {
      position: absolute; z-index: 1; left: 0; bottom: calc(100% + 6px); padding: 6px 0;
      /* --z — масштаб панели: zoom умножает и vw, поэтому делим, чтобы меню не вылезало за окно. */
      width: max-content; min-width: 340px; max-width: min(460px, calc((100vw - 24px) / var(--z, 1)));
      overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;
      scrollbar-width: thin; scrollbar-color: var(--gold-dk) transparent;
      background:
        radial-gradient(130% 60% at 0% 0%, rgba(210, 120, 47, .12), transparent 60%),
        linear-gradient(160deg, #1A1613 0%, #100D0B 55%, #0A0807 100%);
      color: var(--parch); border: 1px solid rgba(200, 162, 74, .32); border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, .55);
      font: 400 14px/1.25 var(--f-text);
    }
    .menu[hidden] { display: none; }
    .menu-head { padding: 3px 11px 7px; font: 400 14px/1 var(--f-display); color: var(--gold); letter-spacing: .02em; }
    .menu-item {
      display: flex; align-items: center; gap: 7px; width: 100%; height: 30px; padding: 0 11px; margin: 0;
      border: 0; border-top: 1px solid rgba(200, 162, 74, .18); background: transparent;
      color: var(--parch); font: 600 13px/1 var(--f-text); text-align: left;
    }
    .menu-item:hover { background: rgba(42, 35, 28, .75); }
    .menu-item.is-open { color: var(--unique-lt); }
    .chev { display: inline-block; width: 9px; color: var(--gold); font-size: 11px; transition: transform .12s; }
    .menu-item.is-open .chev { transform: rotate(90deg); }
    .orig { padding: 0 0 8px; background: rgba(0, 0, 0, .32); box-shadow: inset 2px 0 0 var(--unique-dk); }
    .orig-hint { width: 0; min-width: 100%; box-sizing: border-box; padding: 6px 11px 6px 27px; color: var(--parch-dk); font-size: 12px; line-height: 1.3; }
    .orow { display: flex; align-items: center; gap: 8px; height: 26px; padding: 0 9px 0 27px; }
    .orow:hover { background: rgba(42, 35, 28, .6); }
    .orow.is-flash { animation: ptb-flash 1.4s ease-out; }
    @keyframes ptb-flash { 0%, 35% { background: rgba(210, 120, 47, .32); } 100% { background: transparent; } }
    @media (prefers-reduced-motion: reduce) { .orow.is-flash { animation: none; background: rgba(210, 120, 47, .2); } }
    .olabel { flex: 1; min-width: 0; font-size: 13px; color: var(--parch); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .orow.is-any .olabel { color: var(--parch-dk); }
    .seg { display: flex; flex: none; border: 1px solid rgba(200, 162, 74, .3); border-radius: 4px; overflow: hidden; }
    .seg button {
      min-width: 34px; height: 20px; padding: 0 7px; margin: 0; white-space: nowrap; border: 0; border-left: 1px solid rgba(200, 162, 74, .2);
      background: transparent; color: var(--mute); font: 600 11px/20px var(--f-text); text-align: center;
    }
    .seg button:first-child { border-left: 0; }
    .seg button:hover { background: rgba(200, 162, 74, .14); color: var(--parch); }
    .seg button.is-on { background: rgba(210, 120, 47, .32); color: var(--unique-lt); }
    .seg button.m-any.is-on { background: rgba(232, 220, 192, .1); color: var(--parch); }
    .orig-foot { display: flex; justify-content: flex-end; padding: 8px 9px 0 27px; }
    .reset {
      height: 22px; padding: 0 9px; border-radius: 4px; border: 1px solid rgba(200, 162, 74, .32);
      background: transparent; color: var(--gold); font: 600 11px/20px var(--f-text);
    }
    .reset:hover { background: rgba(200, 162, 74, .14); color: var(--unique-lt); }
    .reset:disabled { opacity: .35; cursor: default; background: transparent; color: var(--gold); }

    /* Масштаб панели: маленькое «100%» сразу за названием — подальше от «−»,
       чтобы не перепутать и не задеть случайно (поле ровно по тексту).
       По умолчанию полупрозрачное — видно, что его можно поменять, но взгляд
       не цепляет. Другой масштаб — золотом, рядом ↺ «вернуть 100%». */
    .size { display: flex; align-items: center; gap: 1px; margin-left: 8px; }
    .size-input {
      width: 34px; height: 16px; padding: 0 2px; margin: 0;
      border: 1px solid transparent; border-radius: 3px; background: transparent;
      color: var(--gold); font: 600 11px/14px var(--f-text); font-variant-numeric: tabular-nums;
      text-align: center; outline: none; cursor: pointer;
      transition: color .12s, border-color .12s, background .12s, opacity .12s;
    }
    .size.is-default .size-input { color: var(--parch-dk); opacity: .5; font-weight: 400; }
    .size-input:hover, .size.is-default .size-input:hover { opacity: 1; border-color: rgba(200, 162, 74, .32); background: rgba(200, 162, 74, .08); }
    .size-input:focus, .size.is-default .size-input:focus {
      opacity: 1; cursor: text; color: var(--parch); font-weight: 600;
      border-color: var(--gold); background: rgba(0, 0, 0, .45);
    }
    .size-input::selection { background: rgba(200, 162, 74, .45); color: #fff; }
    .size-reset {
      width: 16px; height: 16px; padding: 0; border: 0; border-radius: 3px;
      background: transparent; color: var(--gold); font: 400 12px/16px var(--f-text); text-align: center;
    }
    .size-reset[hidden] { display: none; }
    .size-reset:hover { background: rgba(200, 162, 74, .14); color: var(--unique-lt); }

    .list {
      display: grid; grid-template-columns: minmax(0, 1fr) 38px 86px auto; column-gap: 7px; align-content: start;
      /* overflow-x: hidden — при дробном масштабе (панель 130% × Windows 110%)
         набегает доля пикселя, и Chrome рисовал лишнюю горизонтальную полосу. */
      max-height: 240px; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;
      border-top: 1px solid rgba(200, 162, 74, .18);
      scrollbar-width: thin; scrollbar-color: var(--gold-dk) transparent;
    }
    .seller {
      grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center;
      height: 30px; padding: 0 6px 0 11px; cursor: pointer;
      border-bottom: 1px solid rgba(74, 62, 44, .35);
    }
    .seller:last-child { border-bottom: 0; }
    .seller:hover, .seller.is-open { background: rgba(42, 35, 28, .75); }
    .seller.is-open .acc { color: var(--unique-lt); }
    .acc { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .count { font: 600 13px/1 var(--f-text); color: var(--gem); text-align: right; white-space: nowrap; }
    .price {
      display: flex; align-items: center; justify-content: flex-end; gap: 4px; min-width: 0;
      font: 400 13.5px/1 var(--f-text); color: var(--parch); white-space: nowrap;
    }
    .amt { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .cur { flex: none; width: 18px; height: 18px; object-fit: contain; }
    .cur-text { flex: none; font: 400 12px var(--f-text); color: var(--parch-dk); }
    .more, .noprice { color: var(--mute); }

    .buy {
      position: relative;
      min-width: 66px; height: 22px; padding: 0 9px; border-radius: 4px;
      border: 1px solid rgba(240, 162, 90, .5); background: rgba(210, 120, 47, .16);
      color: var(--unique-lt); font: 700 11px/20px var(--f-text); text-transform: uppercase; letter-spacing: .06em;
      white-space: nowrap; transition: background .12s, color .12s, border-color .12s;
    }
    /* Нажатие засчитывается по всей ячейке кнопки: по бокам — этим полем,
       сверху и снизу — в обработчике клика (по координатам внутри своей строки,
       чтобы промах никогда не попал в кнопку соседнего продавца). */
    .buy::before { content: ''; position: absolute; top: 0; bottom: 0; left: -7px; right: -7px; }
    .buy:hover { background: var(--unique); border-color: var(--unique-lt); color: #1A0F08; }
    .buy:active { transform: translateY(1px); }

    /* Итог нажатия. Ждём ответа (~0,3 с) — вдавленная тёмная кнопка с бегущими
       точками: сразу видно, что нажатие принято, и не путается с наведением. */
    .buy.is-busy, .buy.is-busy:hover {
      background: rgba(0, 0, 0, .45); border-color: var(--unique-lt); color: var(--unique-lt); cursor: progress;
      box-shadow: inset 0 1px 3px rgba(0, 0, 0, .6);
    }
    .dots { display: inline-flex; gap: 4px; vertical-align: middle; }
    .dots i { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: ptb-dot .6s ease-in-out infinite; }
    .dots i:nth-child(2) { animation-delay: .1s; }
    .dots i:nth-child(3) { animation-delay: .2s; }
    @keyframes ptb-dot { 0%, 100% { opacity: .3; transform: none; } 40% { opacity: 1; transform: translateY(-2px); } }
    /* Отправлено: зелёная ✓, строка с полоской, ник приглушён. */
    .buy.is-ok { border-color: rgba(122, 200, 96, .75); background: rgba(92, 176, 68, .18); color: #95E07F; font-size: 13px; }
    .buy.is-ok:hover { background: #5DAF48; border-color: #95E07F; color: #0B1F06; }
    /* Нарасхват: золото — можно нажать ещё раз. */
    .buy.is-demand { border-color: rgba(232, 196, 96, .75); background: rgba(200, 162, 74, .2); color: #F2D27A; }
    .buy.is-demand:hover { background: var(--gold); border-color: #F2D27A; color: #1A1206; }
    /* Ошибка: красная, текст ошибки — по наведению. Нажать можно ещё раз. */
    .buy.is-err { border-color: rgba(232, 92, 74, .8); background: rgba(196, 52, 38, .22); color: #FF9A8A; }
    .buy.is-err:hover { background: #C63A2B; border-color: #FF8C7A; color: #FFF2EF; }
    .seller.is-ok { box-shadow: inset 2px 0 0 #6CC255; }
    .seller.is-ok .acc { color: var(--parch-dk); }
    .seller.is-demand { box-shadow: inset 2px 0 0 var(--gold); }
    .seller.is-err { box-shadow: inset 2px 0 0 #E25A48; }
    @media (prefers-reduced-motion: reduce) { .dots i { animation: none; opacity: .8; } }

    .lots {
      grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; padding: 2px 0 3px;
      background: rgba(0, 0, 0, .32); box-shadow: inset 2px 0 0 var(--unique-dk);
      border-bottom: 1px solid rgba(74, 62, 44, .35);
    }
    .lot { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; height: 24px; padding: 0 6px 0 20px; cursor: pointer; }
    .lot:hover { background: rgba(42, 35, 28, .7); }
    .lot-name { color: var(--parch-dk); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lot .cur { width: 16px; height: 16px; }

    .empty { padding: 8px 11px; color: var(--mute); font-size: 13px; border-top: 1px solid rgba(200, 162, 74, .18); }

    .toast {
      /* z-index: итог покупки виден и поверх открытого меню настроек */
      position: absolute; z-index: 2; left: 0; bottom: calc(100% + 6px); max-width: 330px;
      background: #141110; color: #E8DCC0; border: 1px solid rgba(200, 162, 74, .32); border-radius: 6px; padding: 7px 11px;
      font: 400 13px/1.35 "Segoe UI", system-ui, -apple-system, sans-serif;
      box-shadow: 0 6px 18px rgba(0, 0, 0, .55); opacity: 0; transform: translateY(4px);
      transition: opacity .16s, transform .16s; pointer-events: none;
    }
    .toast.show { opacity: 1; transform: none; }
    .toast.ok { box-shadow: 0 6px 18px rgba(0, 0, 0, .55), inset 3px 0 0 #6CC255; }
    .toast.demand { box-shadow: 0 6px 18px rgba(0, 0, 0, .55), inset 3px 0 0 #C8A24A; color: #F2E2B0; }
    .toast.err { box-shadow: 0 6px 18px rgba(0, 0, 0, .55), inset 3px 0 0 #E25A48; border-color: rgba(232, 92, 74, .55); color: #FFD9D2; }
    .toast.ok, .toast.demand, .toast.err { padding-left: 14px; }
    button:focus-visible, a:focus-visible { outline: 1px solid var(--gold); outline-offset: 1px; }
  `;

  loadSettings();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scheduleRender);
})();
