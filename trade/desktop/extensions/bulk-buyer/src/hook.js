// Работает в мире страницы (world: MAIN). Ничего не запрашивает сам:
// только читает ответы, которые сайт трейда и так получает от своего API,
// и пересылает их панели через window.postMessage.
(() => {
  if (window.__ptbHooked) return;
  window.__ptbHooked = true;

  // whisper — ответ сайта на «Отправиться в убежище» / «Личное сообщение»:
  // POST {"token": "<hideout_token | whisper_token лота>"} →
  // {"success": true} | {"success": false} (предмет нарасхват) | {"error": {"code", "message"}}.
  const API_RE = /\/api\/trade2?\/(fetch|search|data\/static|whisper)\b/;

  // Адрес может быть относительным ("api/trade/fetch/..."), поэтому сначала
  // приводим его к полному виду, а уже потом сверяем.
  const absolute = (url) => {
    try { return new URL(String(url || ''), location.href).href; } catch { return String(url || ''); }
  };
  const kindOf = (url) => {
    const m = absolute(url).match(API_RE);
    return m ? m[1] : null;
  };
  const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

  const post = (msg) => window.postMessage({ __ptb: 1, ...msg }, window.location.origin);

  // У поиска пересылаем и имя уника из запроса: неопознанные уники приходят в
  // выдаче без имени, а пыль (src/dust.js) считается по имени.
  const searchName = (body) => {
    const q = typeof body === 'string' ? parse(body) : null;
    const name = q && q.query && q.query.name;
    if (typeof name === 'string') return name;
    return name && typeof name.option === 'string' ? name.option : null;
  };
  const forward = (url, text, body) => {
    const kind = kindOf(url);
    if (!kind || kind === 'whisper' || !text) return;
    const data = parse(text);
    if (!data) return;
    const msg = { kind, url: absolute(url), data };
    if (kind === 'search') msg.name = searchName(body);
    post(msg);
  };

  // Ответ на покупку пересылаем всегда, даже с ошибкой и без тела (status 0 —
  // сеть или отмена): панели нужен и сам факт ответа, и токен лота из запроса.
  const tokenOf = (body) => {
    const data = typeof body === 'string' ? parse(body) : null;
    return (data && typeof data.token === 'string') ? data.token : null;
  };
  const forwardWhisper = (url, token, status, text) => {
    post({ kind: 'whisper', url: absolute(url), token, status, data: text ? parse(text) : null });
  };

  // fetch
  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    const promise = nativeFetch.apply(this, arguments);
    const kind = kindOf(url);
    if (kind === 'whisper') {
      const token = tokenOf(init && init.body);
      promise
        .then((res) => res.clone().text().then((text) => forwardWhisper(res.url || url, token, res.status, text)))
        .catch(() => forwardWhisper(url, token, 0, ''));
    } else if (kind) {
      const body = kind === 'search' && init ? init.body : null;
      promise
        .then((res) => res.clone().text().then((text) => forward(res.url || url, text, body)))
        .catch(() => {});
    }
    return promise;
  };

  // XMLHttpRequest (сайт трейда ходит через jQuery.ajax, то есть сюда)
  const nativeOpen = XMLHttpRequest.prototype.open;
  const nativeSend = XMLHttpRequest.prototype.send;
  const textOf = (xhr) => {
    if (xhr.responseType === '' || xhr.responseType === 'text') return xhr.responseText;
    if (xhr.responseType === 'json') return JSON.stringify(xhr.response);
    return null;
  };
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ptbUrl = url;
    return nativeOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const kind = kindOf(this.__ptbUrl);
    if (kind === 'whisper') {
      const token = tokenOf(body);
      // loadend приходит и после load, и после error/abort/timeout.
      this.addEventListener('loadend', () => {
        let text = null;
        try { text = textOf(this); } catch { /* тела нет */ }
        forwardWhisper(this.responseURL || this.__ptbUrl, token, this.status, text);
      });
    } else if (kind) {
      this.addEventListener('load', () => {
        try { forward(this.responseURL || this.__ptbUrl, textOf(this), body); } catch { /* ответ не наш или битый — пропускаем */ }
      });
    }
    return nativeSend.apply(this, arguments);
  };
})();
