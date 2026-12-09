# Exile Desk

**A companion for Path of Exile 2.** Campaign route and timer, in-game overlays, a trading desk,
a currency exchange helper and reference tools, in one Windows app.

[Wiki](https://github.com/m4vik/ExileDeskTools/wiki) · [Use cases](https://github.com/m4vik/ExileDeskTools/wiki/Use-Cases) · [Hotkeys](https://github.com/m4vik/ExileDeskTools/wiki/Hotkeys) · [Changelog](CHANGELOG.md) · [Русская версия](README.ru.md)

![Campaign page](docs/wiki/img/campaign-running.png)

The 1.0 update adds a launch farming library, a searchable English and Chinese resource directory, a gold-aware exchange planner, and importable campaign routes with manual Act 5 and 6 milestones. [Release changes](CHANGELOG_1_0_UPDATE.md)

## What it does

- **Campaign timer.** Follows your run through the route with `Client.txt`. Zones split by themselves,
  and the timer compares you against a reference run. A compact overlay stays on top of the game.
- **ExileDesk Trade.** A separate trading window: live search, bulk buy, spreads and flips, and a regex
  builder for the in-game search box. Pin it into the Trade tab or keep it as its own window.
- **Vaal Street.** A panel beside the Currency Exchange. It reads the order tables, shows the spread and
  flip ideas, and types your numbers into the game. You still place every order.
- **Reward prices.** Price tags on Expedition, vendor and Ritual rewards.
- **Info bars.** Strips around the game window, with narrowing (F2) for a wide screen.
- **Builds and packs.** Keep your active build, and import build and hint packs as JSON.
- **Library, Conveyor, Craft, Ritual, Instilling, References.** Regex library, stash pricing,
  crafting recipes, Tribute and amulet pickers, and reference sheets for classes and runes.

![Vaal Street page](docs/wiki/img/vaal-street-page.png)

## How it stays honest

- It reads the game's `Client.txt` log and the screen, only while you use a feature. It does not read
  game memory.
- Nothing is sent or clicked for you. Every order, whisper and purchase is your click.
- Every key is a default you can change in Settings → Hotkeys.

## Requirements

- Windows 10 or 11, x64
- Path of Exile 2, in windowed or borderless mode for the overlays

## Install

No packaged release yet. Build the installer from source:

1. Install Git, then clone this repository.
2. Double-click `Build-Installer-Full.cmd`. It installs what's missing (Node.js 24, Rust, Visual Studio
   Build Tools with C++), runs the tests, builds the installer and opens its folder. Use `-CheckOnly` to
   see what's missing without building.

Manual build: run `npm ci`, then `pwsh -File .\Build-Installer.ps1`. The installer lands in
`src-tauri/target/installer/`.

## Quick start

1. **Settings → Game log**: let Exile Desk find `Client.txt`.
2. **Campaign**: pick a route and press **Start run** when you enter the first zone.
3. Press **Ctrl+Shift+F10** to show the timer over the game.
4. Copy an item in game with **Ctrl+C** and press **Ctrl+Shift+E** for reward prices.

Full walkthroughs are in the [Use cases](https://github.com/m4vik/ExileDeskTools/wiki/Use-Cases) page.

| Keys | What it does |
|---|---|
| Ctrl+Shift+Space | Dashboard |
| Ctrl+Shift+F9 | Campaign split |
| Ctrl+Shift+F10 | Timer overlay on or off |
| Ctrl+Shift+E | Reward prices |
| Ctrl+Shift+X | Vaal Street panel |
| Ctrl+D | Price check the copied item |

## Develop

```powershell
npm ci
npm run dev        # web preview on http://localhost:3000
npm run desktop -- dev   # Tauri app
npm test           # server and shared logic tests
npm run build      # type check and UI build
```

The market service runs separately with `npm run market` on `127.0.0.1:4178`.

## Project

- Desktop shell: Tauri 2, Rust (windows, global hotkeys, log reading) and React + TypeScript.
- Trade: its own Electron app with a React front end, docked into the Exile Desk window on Windows.
- Market data: a local or private Node.js + Fastify + SQLite service.

This is an unofficial fan tool. It is not affiliated with Grinding Gear Games.
