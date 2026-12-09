# ExileDesk Trade

ExileDesk Trade is a separate trading app, built into Exile Desk. It has its own window, which you
can dock into Exile Desk's **Trade** tab (Pin here) or keep as a separate window (Unpin to window).
Its backend also supplies the market prices that Exile Desk's info bars and Vaal Street use.

![Trade tab in Exile Desk](img/page-trade.png)

The Trade tab shows the docked window. Outside the desktop app, this tab only explains that Trade runs
in the desktop app.

## Opening and docking

- **Trade tab → Pin here / Unpin to window.** Pinned, the Trade window sits inside the page.
  Unpinned, it is a normal window with its own title bar.
- **Close button on an unpinned window** does not quit Trade. It hides the window, and Exile Desk brings
  it back into the Trade tab. Use Exile Desk's own close to quit both.
- **Start** (Trade tab) starts Trade if it isn't running.
- **Trade journal** is a second view in the Trade tab, next to ExileDesk Trade.

## The five tabs

Switch with **Ctrl+1 … Ctrl+5**, or open any screen through **Ctrl+K**, which lists every sub-view.

- **Board**: the main prices for your league. Start here to check the market.
- **Stash**: your holdings and what to do with them. Sub-views: Stash, Merchant, Arbitrage, Strat Calculator.
- **Trading**: the live half of the app. Sub-views:
  - **Workspace**: the working area for searches and results, including bulk buy setup.
  - **Live**: live search, which shows new listings as they are posted. Trade does not buy or whisper
    for you; each action is your click.
  - **Regex**: builds the regex string for the in-game search box. Pick a kind (waystone, tablet, relic),
    set Include / Exclude / Must have mods, and copy the string.
  - **Mods**: the mod tables for each item base, with tiers. Built locally on first start when no seed is
    shipped; it says so while it builds.
- **Economy**: market data over time. Sub-views: Hold, Inflation, Top movers, Market, Spreads, Uniques.
  Spreads is the one to use for flips.
- **Settings**: Trade's own settings, including the Bulk Buyer switch and the travel hotkey (Ctrl+G).

Bulk buy uses the PoE Bulk Buyer extension, built into the trade site. A switch in Workspace turns it on
or off.

## Keys

- **Ctrl+G**: travel to hideout (global; change it in Trade's settings).
- **Ctrl+K**: command palette. Type a screen name, press Enter.
- **Ctrl+1 … Ctrl+5**: the five tabs in order.

## Examples

**Checking a flip before you trade**
1. Press Ctrl+K and type "spreads" to open **Economy → Spreads**.
2. Look for items with a wide spread and steady volume. Open the item on Board for its history.
3. If it still looks good, move to Vaal Street to place the order in game.

**Building a regex for a farming setup**
1. Open **Trading → Regex** (Ctrl+K "regex").
2. Choose the kind (for example waystones), add the mods you want under Must have.
3. Copy the string. Paste it into the game's search box, or save it to Library and paste it with Ctrl+Shift+R.

**Live search for one item**
1. Open **Trading → Live** and set the item and its mods.
2. Watch the new listings. Each one is yours to whisper or ignore.

## Tips

- The **league** in Exile Desk's header is the league Trade uses too.
- Switching Exile Desk tabs does not close Trade; a pinned window is hidden while you are elsewhere.
- If a tab is empty on first start, wait a moment: the market service and mod tables fill in by themselves.
- Trade's data pages need its backend running. If they say "backend unreachable", start Trade from the
  Trade tab.
