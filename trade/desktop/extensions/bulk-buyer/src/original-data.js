// Кнопка ORIGINAL (с 0.7.0): какие поля она выставляет и как они подписаны.
// Один файл на два мира: его грузят и кнопка в мире страницы (src/original.js),
// и панель в изолированном мире (src/panel.js, меню настроек) — у каждого своя копия
// в своём globalThis.
//
// key — поле «Разное» (misc_filters) в форме сайта; у влияния — стат трейда (stat):
// «Нет» кладёт его в группу «НЕ», «Да» — в группу «И» (как Евген ставит руками).
// def — набор по умолчанию (Евген 30.11): no / yes / any. Синтезированные в лиге 3.30
// убрали (только Стандарт), Предвидение (Foreseeing — на предмет применили Замок Хинекоры) —
// не про «оригинал»: оба по умолчанию «Все», внизу списка.
// Подписи — слова самого сайта (/api/trade/data/filters на языке сайта), у влияния своя.
//
// PoE2 (trade2, с 0.8.0) — свой набор полей: в «Разном» trade2 нет влияний, вырожденных,
// синтеза и т. п., зато есть «Освящённый» и «Очернённый». Набор выбирается по адресу
// (/trade2…), подписи — тоже слова самого trade2 (/api/trade2/data/filters).
(() => {
  const FIELDS_POE1 = [
    { key: 'corrupted', def: 'no' },
    { key: 'twice_corrupted', def: 'no' },
    { key: 'mutated', def: 'no' },
    { key: 'vestigial', def: 'no' },
    { key: 'fractured_item', def: 'no' },
    { key: 'influence', def: 'no', stat: 'pseudo.pseudo_has_influence_count' },
    { key: 'searing_item', def: 'any' },
    { key: 'tangled_item', def: 'any' },
    { key: 'mirrored', def: 'any' },
    { key: 'split', def: 'any' },
    { key: 'crafted', def: 'any' },
    { key: 'veiled', def: 'any' },
    { key: 'crucible_item', def: 'any' },
    { key: 'foreseeing', def: 'any' },
    { key: 'synthesised_item', def: 'any' },
  ];
  // PoE2: «оригинал» — не осквернён (и не дважды), не освящён (Sanctified — предмет больше не
  // меняется), не культивированный уник ваал (аналог Foulborn), не расколот. Очернённый
  // (desecrated) и нераскрытый — про крафт, а не про «оригинал»: по умолчанию «Все».
  const FIELDS_POE2 = [
    { key: 'corrupted', def: 'no' },
    { key: 'twice_corrupted', def: 'no' },
    { key: 'sanctified', def: 'no' },
    { key: 'mutated', def: 'no' },
    { key: 'fractured_item', def: 'no' },
    { key: 'desecrated', def: 'any' },
    { key: 'veiled', def: 'any' },
    { key: 'mirrored', def: 'any' },
    { key: 'crafted', def: 'any' },
    { key: 'foreseeing', def: 'any' },
  ];
  // Подписи полей trade2 на 8 языках — с /api/trade2/data/filters.
  const FIELDS2_LABELS = {
    en: { corrupted: 'Corrupted', twice_corrupted: 'Twice Corrupted', sanctified: 'Sanctified', mutated: 'Cultivated Vaal Unique', fractured_item: 'Fractured', desecrated: 'Desecrated', veiled: 'Unrevealed', mirrored: 'Mirrored', crafted: 'Crafted', foreseeing: 'Foreseeing' },
    ru: { corrupted: 'Осквернённый', twice_corrupted: 'Дважды осквернённый', sanctified: 'Освящённый', mutated: 'Культивированный уникальный предмет ваал', fractured_item: 'Расколотый', desecrated: 'Очернённый', veiled: 'Нераскрытый', mirrored: 'Отзеркаленный', crafted: 'Свойства мастера', foreseeing: 'Предвидение' },
    pt: { corrupted: 'Corrompido', twice_corrupted: 'Corrompido Duas Vezes', sanctified: 'Santificado', mutated: 'Único Vaal Cultivado', fractured_item: 'Trincado', desecrated: 'Profanado', veiled: 'Oculto', mirrored: 'Espelhado', crafted: 'Refinado', foreseeing: 'Prevendo' },
    th: { corrupted: 'มีมลทิน', twice_corrupted: 'มีมลทินคู่', sanctified: 'พิสุทธิ์', mutated: 'ไอเทมยูนิควาล์ที่บ่มเพาะ', fractured_item: 'แตกร้าว', desecrated: 'สามานย์', veiled: 'ยังไม่ถูกเปิดเผย', mirrored: 'ภาพสะท้อน', crafted: 'ถูกคราฟท์', foreseeing: 'มีการหยั่งรู้' },
    de: { corrupted: 'Verderbt', twice_corrupted: 'Doppelt verderbt', sanctified: 'Geheiligt', mutated: 'Einzigartiger Vaal-Gegenstand', fractured_item: 'Brüchig', desecrated: 'Entweiht', veiled: 'Verhüllt', mirrored: 'Gespiegelt', crafted: 'Angefertigt', foreseeing: 'Vorausschau' },
    fr: { corrupted: 'Corrompu', twice_corrupted: 'Double corruption', sanctified: 'Sanctifié', mutated: 'Unique Vaal cultivé', fractured_item: 'Fissuré', desecrated: 'Profané', veiled: 'Dissimulé', mirrored: 'Reflété', crafted: 'Fabriqué', foreseeing: 'Prévoir' },
    es: { corrupted: 'Corrupto', twice_corrupted: 'Doblemente corrupto', sanctified: 'Santificado', mutated: 'Único vaal cultivado', fractured_item: 'Fracturado', desecrated: 'Profanado', veiled: 'Sin revelar', mirrored: 'Reflejado', crafted: 'Fabricado', foreseeing: 'Predicción' },
    ja: { corrupted: 'コラプト状態', twice_corrupted: '二重コラプト', sanctified: '聖別化された', mutated: '培養済みヴァールユニーク', fractured_item: 'フラクチャー', desecrated: '冒涜された', veiled: '未発現', mirrored: 'ミラー化', crafted: 'クラフト済み', foreseeing: '予見' },
  };
  const MODES = ['any', 'yes', 'no'];

  // Все 8 языков сайта; названия полей и Все/Да/Нет — с /api/trade/data/filters языка,
  // «Имеет # влияний» — с /api/trade/data/stats, остальное — свои фразы.
  const LABELS_ALL = {
    en: {
      fields: {
        corrupted: 'Corrupted', twice_corrupted: 'Twice Corrupted', mutated: 'Foulborn',
        vestigial: 'Vestigial', foreseeing: 'Foreseeing', fractured_item: 'Fractured Item',
        synthesised_item: 'Synthesised Item', influence: 'Influence',
        searing_item: 'Searing Exarch Item', tangled_item: 'Eater of Worlds Item',
        mirrored: 'Mirrored', split: 'Split', crafted: 'Crafted', veiled: 'Veiled',
        crucible_item: 'Crucible Item',
      },
      influenceTip: 'Has # Influences',
      modes: { any: 'Any', yes: 'Yes', no: 'No' },
      // меню настроек в панели
      settings: 'Settings', item: 'ORIGINAL button',
      itemHint: 'What the ORIGINAL button next to “Search” sets in the filters',
      reset: 'Reset to default',
      // кнопка на странице
      apply: 'Set filters for original items:', clear: 'Remove these filters',
      then: 'Then press “{s}”', setup: 'Change the set: ⚙ in the PoE Bulk Buyer panel',
      empty: 'Nothing is selected. Set it up: ⚙ in the PoE Bulk Buyer panel',
    },
    ru: {
      fields: {
        corrupted: 'Осквернённый', twice_corrupted: 'Дважды осквернённый', mutated: 'Нечестивое',
        vestigial: 'Вырожденный', foreseeing: 'Предвидение', fractured_item: 'Расколотый предмет',
        synthesised_item: 'Синтезированный предмет', influence: 'Влияние',
        searing_item: 'Предмет Пламенного экзарха', tangled_item: 'Предмет Пожирателя миров',
        mirrored: 'Отзеркаленный', split: 'Разделить', crafted: 'Свойства мастера',
        veiled: 'Завуалированное', crucible_item: 'Предмет Горнила',
      },
      influenceTip: 'Имеет # влияний',
      modes: { any: 'Все', yes: 'Да', no: 'Нет' },
      settings: 'Настройки', item: 'Кнопка ORIGINAL',
      itemHint: 'Что кнопка ORIGINAL рядом с «Поиском» выставляет в фильтрах',
      reset: 'Вернуть по умолчанию',
      apply: 'Выставить фильтры «оригинала»:', clear: 'Убрать эти фильтры',
      then: 'Затем нажмите «{s}»', setup: 'Изменить набор — ⚙ в панели PoE Bulk Buyer',
      empty: 'Ничего не выбрано. Настроить — ⚙ в панели PoE Bulk Buyer',
    },
    pt: {
      fields: {
        corrupted: 'Corrompido', twice_corrupted: 'Corrompido Duas Vezes', mutated: 'Natimpuro',
        vestigial: 'Vestigial', foreseeing: 'Prevendo', fractured_item: 'Item Trincado',
        synthesised_item: 'Item Sintetizado', influence: 'Influência',
        searing_item: 'Item do Exarca Cauterizado', tangled_item: 'Item do Devorador de Mundos',
        mirrored: 'Espelhado', split: 'Dividir', crafted: 'Refinado', veiled: 'Oculto',
        crucible_item: 'Item do Crisol',
      },
      influenceTip: 'Com # Influências',
      modes: { any: 'Qualquer', yes: 'Sim', no: 'Não' },
      settings: 'Configurações', item: 'Botão ORIGINAL',
      itemHint: 'O que o botão ORIGINAL, ao lado do botão de busca, marca nos filtros',
      reset: 'Restaurar padrão',
      apply: 'Marcar filtros de itens originais:', clear: 'Remover estes filtros',
      then: 'Depois clique em “{s}”', setup: 'Mudar a seleção: ⚙ no painel PoE Bulk Buyer',
      empty: 'Nada selecionado. Configure: ⚙ no painel PoE Bulk Buyer',
    },
    th: {
      fields: {
        corrupted: 'มีมลทิน', twice_corrupted: 'มีมลทินคู่', mutated: 'ชั่วช้า',
        vestigial: 'ค้างกาล', foreseeing: 'มีการหยั่งรู้', fractured_item: 'ไอเทมแตกร้าว',
        synthesised_item: 'ไอเทมสังเคราะห์', influence: 'อิทธิพล',
        searing_item: 'ไอเทมอุปราชอาบเพลิง', tangled_item: 'ไอเทมผู้กลืนกินโลกา',
        mirrored: 'ภาพสะท้อน', split: 'แยกส่วน', crafted: 'ถูกคราฟท์', veiled: 'ถูกผนึก',
        crucible_item: 'ไอเทมครูซิเบิล',
      },
      influenceTip: 'มีอิทธิพล #',
      modes: { any: 'อะไรก็ได้', yes: 'ใช่', no: 'ไม่ใช่' },
      settings: 'การตั้งค่า', item: 'ปุ่ม ORIGINAL',
      itemHint: 'ปุ่ม ORIGINAL ข้างปุ่มค้นหาจะตั้งตัวกรองอะไรบ้าง',
      reset: 'คืนค่าเริ่มต้น',
      apply: 'ตั้งตัวกรองสำหรับไอเทมดั้งเดิม:', clear: 'เอาตัวกรองเหล่านี้ออก',
      then: 'จากนั้นกด “{s}”', setup: 'เปลี่ยนชุดตัวกรอง: ⚙ ในแผง PoE Bulk Buyer',
      empty: 'ยังไม่ได้เลือกอะไร ตั้งค่าได้ที่ ⚙ ในแผง PoE Bulk Buyer',
    },
    de: {
      fields: {
        corrupted: 'Verderbt', twice_corrupted: 'Doppelt verderbt', mutated: 'Fäulsnisgeboren',
        vestigial: 'Spurenhaft', foreseeing: 'Vorausschau', fractured_item: 'Brüchiger Gegenstand',
        synthesised_item: 'Synthetisierter Gegenstand', influence: 'Einfluss',
        searing_item: 'Exarch-Gegenstand', tangled_item: 'Weltenfresser-Gegenstand',
        mirrored: 'Gespiegelt', split: 'Teilen', crafted: 'Angefertigt', veiled: 'Verhüllt',
        crucible_item: 'Crucible-Gegenstand',
      },
      influenceTip: 'Hat # Einflüsse',
      modes: { any: 'Beliebig', yes: 'Ja', no: 'Nein' },
      settings: 'Einstellungen', item: 'ORIGINAL-Knopf',
      itemHint: 'Was der ORIGINAL-Knopf neben der Suche in den Filtern setzt',
      reset: 'Auf Standard zurücksetzen',
      apply: 'Filter für Originalgegenstände setzen:', clear: 'Diese Filter entfernen',
      then: 'Dann auf „{s}“ klicken', setup: 'Auswahl ändern: ⚙ im Panel PoE Bulk Buyer',
      empty: 'Nichts ausgewählt. Einstellen: ⚙ im Panel PoE Bulk Buyer',
    },
    fr: {
      fields: {
        corrupted: 'Corrompu', twice_corrupted: 'Double corruption', mutated: 'Malgendré',
        vestigial: 'Vestigial', foreseeing: 'Prévoir', fractured_item: 'Objet fissuré',
        synthesised_item: 'Objet synthétisé', influence: 'Influence',
        searing_item: 'Objet de l\'Exarque ardent', tangled_item: 'Objet du Mangeur de mondes',
        mirrored: 'Reflété', split: 'Diviser', crafted: 'Fabriqué', veiled: 'Crypté',
        crucible_item: 'Objet du Creuset',
      },
      influenceTip: 'A # Influences',
      modes: { any: 'Tous', yes: 'Oui', no: 'Non' },
      settings: 'Paramètres', item: 'Bouton ORIGINAL',
      itemHint: 'Ce que le bouton ORIGINAL, à côté de la recherche, règle dans les filtres',
      reset: 'Rétablir par défaut',
      apply: 'Régler les filtres pour les objets d’origine :', clear: 'Retirer ces filtres',
      then: 'Puis cliquez sur « {s} »', setup: 'Changer la sélection : ⚙ dans le panneau PoE Bulk Buyer',
      empty: 'Rien n’est sélectionné. Réglez-le : ⚙ dans le panneau PoE Bulk Buyer',
    },
    es: {
      fields: {
        corrupted: 'Corrupto', twice_corrupted: 'Doblemente corrupto', mutated: 'Impuro',
        vestigial: 'Vestigial', foreseeing: 'Predicción', fractured_item: 'Objeto Fracturado',
        synthesised_item: 'Objeto Sintetizado', influence: 'Influencia',
        searing_item: 'Objeto del Exarca abrasador', tangled_item: 'Objeto del Devorador de mundos',
        mirrored: 'Reflejado', split: 'Dividir', crafted: 'Fabricado', veiled: 'Encriptado',
        crucible_item: 'objeto de Crucible',
      },
      influenceTip: 'Tiene # influencias',
      modes: { any: 'Cualquiera', yes: 'Sí', no: 'No' },
      settings: 'Ajustes', item: 'Botón ORIGINAL',
      itemHint: 'Qué marca en los filtros el botón ORIGINAL, junto a la búsqueda',
      reset: 'Restablecer',
      apply: 'Poner filtros para objetos originales:', clear: 'Quitar estos filtros',
      then: 'Después pulsa «{s}»', setup: 'Cambiar la selección: ⚙ en el panel PoE Bulk Buyer',
      empty: 'No hay nada seleccionado. Configúralo: ⚙ en el panel PoE Bulk Buyer',
    },
    ja: {
      fields: {
        corrupted: 'コラプト状態', twice_corrupted: '二重コラプト', mutated: 'ファウルボーン',
        vestigial: '痕跡', foreseeing: '予見', fractured_item: 'フラクチャーアイテム',
        synthesised_item: 'シンセシスアイテム', influence: 'インフルエンス',
        searing_item: 'シアリング・エグザークアイテム', tangled_item: 'イーター・オブ・ワールズアイテム',
        mirrored: 'ミラー化', split: 'スプリット', crafted: 'クラフト済み', veiled: 'ヴェール',
        crucible_item: 'クルーシブルアイテム',
      },
      influenceTip: '#種類のインフルエンスを持つ',
      modes: { any: '指定なし', yes: 'はい', no: 'いいえ' },
      settings: '設定', item: 'ORIGINALボタン',
      itemHint: '検索ボタンの横にあるORIGINALボタンがフィルターに設定する内容',
      reset: '初期設定に戻す',
      apply: 'オリジナルアイテム用のフィルターを設定:', clear: 'これらのフィルターを外す',
      then: 'その後「{s}」を押してください', setup: 'セットの変更: PoE Bulk Buyerパネルの⚙',
      empty: '何も選択されていません。PoE Bulk Buyerパネルの⚙で設定してください',
    },
  };

  // Набор под игру: 'poe1' (/trade) или 'poe2' (/trade2). LABELS у PoE2 — те же фразы меню,
  // но подписи полей свои.
  const build = (game) => {
    const FIELDS = game === 'poe2' ? FIELDS_POE2 : FIELDS_POE1;
    const LABELS = game === 'poe2'
      ? Object.fromEntries(Object.entries(LABELS_ALL).map(([k, v]) => [k, { ...v, fields: FIELDS2_LABELS[k] || FIELDS2_LABELS.en }]))
      : LABELS_ALL;

    const defaults = () => Object.fromEntries(FIELDS.map((f) => [f.key, f.def]));

    // Дважды осквернённый всегда осквернён: «Осквернённый: Нет» + «Дважды: Да» не найдёт
    // ничего (Евген 30.11 так и попал). Чинит то поле, которое человек не трогал сейчас:
    // поставил «Дважды: Да» — «Осквернённый» тоже «Да»; поставил «Осквернённый: Нет» —
    // «Дважды» тоже «Нет». Возвращает ключи, которые поменялись сами.
    const fix = (cfg, changedKey) => {
      if (cfg.corrupted !== 'no' || cfg.twice_corrupted !== 'yes') return [];
      if (changedKey === 'corrupted') { cfg.twice_corrupted = 'no'; return ['twice_corrupted']; }
      cfg.corrupted = 'yes';
      return ['corrupted'];
    };

    // Сохранённый набор → полный: неизвестное и битое — по умолчанию (новое поле в
    // следующей версии получит своё значение по умолчанию, старые выборы останутся).
    const normalize = (v) => {
      const out = defaults();
      if (v && typeof v === 'object') {
        for (const f of FIELDS) if (MODES.includes(v[f.key])) out[f.key] = v[f.key];
      }
      fix(out, null);
      return out;
    };

    // Выбор в меню: новый полный набор и ключи, поменявшиеся сами (их строки подсветить).
    const setMode = (v, key, mode) => {
      const cfg = normalize(v);
      if (!MODES.includes(mode) || !(key in cfg)) return { cfg, auto: [] };
      cfg[key] = mode;
      return { cfg, auto: fix(cfg, key) };
    };

    // Храним только отличия от умолчания: поменяется умолчание в новой версии — оно дойдёт
    // и до тех, кто это поле не трогал.
    const diff = (cfg) => {
      const out = {};
      for (const f of FIELDS) if (cfg[f.key] !== f.def) out[f.key] = cfg[f.key];
      return out;
    };

    return { game, FIELDS, MODES, LABELS, defaults, normalize, setMode, diff };
  };

  const game = typeof location !== 'undefined' && /^\/trade2(\/|$)/.test(location.pathname || '') ? 'poe2' : 'poe1';
  globalThis.__pbbOriginal = { ...build(game), build };
})();
