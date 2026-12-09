# Паки подсказок и билдов (`exile-desk-pack/1`)

Пак — один JSON-файл, через который любой человек, поставивший Exile Desk из установщика, добавляет
свои подсказки по кампании и/или свои билды. Код менять не нужно.

## Что внутри пака

```
{
  "format": "exile-desk-pack/1",
  "id": "my-pack",            // повторный импорт с тем же id заменяет пак
  "name": "…", "author": "…", "version": "1", "patch": "0.5.5", "source": "https://…",
  "generic":  { "zones": [ … ] },   // общие подсказки для любого билда (Generic-слой)
  "builds":   [ … ],                // билды в формате exile-desk-build/1 (Build-слой)
  "entities": { "kind:slug": … }    // тултипы для разметки [[kind:slug|Текст]]
}
```

- **`generic.zones`** — правки общего маршрута по локациям: `{act, zone, areaId?, visit?, mode, steps, cues, rewards}`.
  `mode: "add"` (по умолчанию) дописывает строки к встроенным, `"replace"` заменяет указанные поля.
  `visit` — какой по счёту визит в город/хаб (1 = первый); без него — все визиты. Зоны, которой нет в маршруте,
  добавляется в конец акта `act` — так можно завести подсказки для Act 5 / Act 6 раньше, чем они появятся в приложении.
- **`builds`** — тот же формат, что и раньше (`docs/GUIDE-AUTHORING.md`, раздел 3). Старые файлы
  `exile-desk-build/1` и гайды Exile-UI / CobraWeed импортируются как есть: приложение само заворачивает их в пак.
- Полные правила (их же получает нейросеть) — `shared/guide/packGuidelines.ts`.
  Проверка — `shared/guide/pack.ts` (`validatePack`): ошибки с точным путём
  (`$.builds[0].zones["The Grelwood"].regex[1].regex …`), неизвестные зоны и акты — предупреждения.

## Где это в приложении (вкладка Builds)

| Кнопка | Что делает |
|---|---|
| Open a JSON file / Import pasted JSON | Импорт пака, билда или гайда Exile-UI. Ошибки и предупреждения — списком под полем |
| Packs → список | Каждый пак: сколько зон и билдов, **Hints on/off** (выключить его общие подсказки), **Remove** (удаляет пак и его билды) |
| Download template | `exile-desk-pack-template.json`: все зоны маршрута с текущими подсказками (`mode: "replace"`) + пример билда |
| Copy AI prompt | Копирует правила + список зон + пример пака — вставить в ChatGPT / Claude перед билдом |
| Export generic hints | Общие подсказки, как они видны сейчас (встроенные + включённые паки), как редактируемый пак |
| Export all mine | Все свои импортированные паки и билды одним файлом — чтобы отдать другому |
| Export (в карточке билда) | Один билд как пак, в т.ч. встроенный — как основа для своего |
| Packs folder | Открывает папку паков `%APPDATA%\work.exiledesk.personal\packs` |

Файлы в папке паков подхватываются сами: при открытии вкладки Builds и при возврате фокуса в окно.
Сломанный файл виден в списке с текстом ошибки. Remove у такого пака удаляет файл.

Хранение: импортированные паки — ключ `guide-packs` в базе приложения, их билды — в `guide-builds` с полем `pack`;
выключенные паки — `guide-packs-off`. Общие подсказки включённых паков накладываются на `genericRoute.json`
при загрузке (`useGuideData` → `applyGeneric`), поэтому их видят все окна: инфо-полосы, Build now, Builds.

## Как сделать билд с нейросетью (без MCP)

1. Builds → **Copy AI prompt**.
2. В чате с нейросетью: вставить промпт, затем текст билда (страница mobalytics целиком, экспорт PoB, видео-гайд текстом).
3. Получившийся JSON вставить в поле импорта → **Import pasted JSON**. Если есть ошибки — скопировать их
   обратно в чат («исправь эти ошибки»), повторить.
4. Builds → выбрать билд кнопкой **Use**.

## MCP-сервер (нейросеть добавляет пак сама)

`server/mcp.ts` — stdio MCP-сервер без зависимостей. Инструменты:

| Tool | Что делает |
|---|---|
| `get_guidelines` | Правила + список зон (вызывать первым) |
| `get_template` | Пример пака (`kind: "example"`) или полный шаблон (`"full"`) |
| `list_zones` | Акты и зоны маршрута: имя как в Client.txt, area id, число визитов |
| `get_generic_hints` | Встроенные подсказки акта/зоны — чтобы не дублировать |
| `validate_pack` | Та же проверка, что в приложении: ошибки и предупреждения с путями |
| `add_pack` | Проверяет и сохраняет `<id>.json` в папку паков (`overwrite: true` — заменить) |
| `list_packs`, `get_pack`, `remove_pack` | Что уже лежит в папке; правка и удаление |

Папка: `--packs-dir <dir>`, иначе `EXILE_DESK_PACKS`, иначе `EXILE_DESK_PROFILE\packs`, иначе
`%APPDATA%\work.exiledesk.personal\packs` (та же, что читает приложение).

**Установленное приложение.** Node и сервер лежат в ресурсах установки, обычно
`%LOCALAPPDATA%\Exile Desk\market-runtime\`. Claude Desktop (`%APPDATA%\Claude\claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "exile-desk": {
      "command": "C:\\Users\\<you>\\AppData\\Local\\Exile Desk\\market-runtime\\node.exe",
      "args": ["C:\\Users\\<you>\\AppData\\Local\\Exile Desk\\market-runtime\\server\\mcp.ts"]
    }
  }
}
```

**Claude Code** (из репозитория или с теми же путями установки):

```
claude mcp add exile-desk -- node C:\path\to\ExileDeskTools\server\mcp.ts
```

Проверка вручную: `npm run mcp`, затем строка
`{"jsonrpc":"2.0","id":1,"method":"tools/list"}` — сервер отвечает списком инструментов.

Пример запроса нейросети: «Вот билд с mobalytics: <ссылка/текст>. Добавь его в Exile Desk как пак».
Нейросеть вызывает `get_guidelines` → пишет пак → `validate_pack` → `add_pack`. В приложении открыть Builds → **Use**.

## Для разработчиков

- После правки `shared/guideData/genericRoute.json`: `npm run pack-template` (перегенерирует
  `docs/templates/pack-template.json` и `pack-example.json`; тест `server/guidePack.test.ts` проверяет, что шаблон актуален).
- Схема меняется в `shared/guide/pack.ts` + правила в `packGuidelines.ts` + этот документ — вместе.
  Новая несовместимая версия — `exile-desk-pack/2` с миграцией в `readPack`; `/1` продолжать принимать.
- Встроенные билды не трогаются: их Export → Import даёт тот же билд (тест «survives export → pack → import»).
- Установщик копирует сервер и его зависимости в `market-runtime` (`Build-Installer.ps1`).

## Маршруты таймера и награды 1.0

В одном паке можно передать маршрут таймера, подсказки для зон и билд. Готовый JSON есть в `docs/templates/pack-example.json`. Поле `routes[].steps` задаёт порядок сплитов. Каждый шаг содержит имя и `zone`. Для автоматического сплита укажите английскую **зону назначения** или ID из Client.txt. Пустая строка означает ручной сплит. Подсказка в `generic.zones` привязана к зоне, где игрок **находится**.

Акты 5 и 6 имеют по одной ручной заготовке. Сохраните префикс `Act 5` или `Act 6` в названии первого шага каждого нового акта и укажите подтверждённые места по порядку. Поля награды `quest`, `scope` (optional, story, league), `permanent` и `source` необязательны. Добавляйте награду, только если источник подтверждает привязку к этой зоне в 1.0. Старые награды из Qimah и Kriar Village не переносятся автоматически.

1. В Builds скопируйте промпт и передайте модели подтверждённые наблюдения или гайд.
2. Импортируйте JSON в Builds. Ошибки содержат путь до конкретного поля.
3. Откройте Campaign → Route, выберите именованный маршрут и включите таймер. Проверьте один обычный переход и один ручной сплит. Для повторного визита пройдите оба входа в город. Действующий забег хранит снимок своих шагов.

Реестр GuyThatDies подтверждает ранние награды, включая Beira, King in the Mists и Blackjaw. В его списке поздних наград на момент проверки остаются Interludes. Источники проверены 9 декабря 2026 г. [Гайд GuyThatDies](https://mobalytics.gg/poe-2/profile/guythatdies/builds/shadow-campaign-daggers) · [Примечания GGG к версии 1.0.0](https://pathofexile2.com/community/post/683)
