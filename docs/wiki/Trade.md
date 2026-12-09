# ExileDesk Trade

ExileDesk Trade is the trading app inside Exile Desk. It prices your stash, finds currency loops and flips,
tracks what a map strategy earns per hour, builds search regex, and runs live searches on the trade site.
Its backend also supplies the prices that Exile Desk's info bars, reward tags and Vaal Street use.

![Trade docked in Exile Desk](img/t-trade-docked.png)

> **About the screenshots.** They were taken between leagues, when only Standard and Hardcore were live,
> so every number comes from **Standard**, whose prices are odd (Chaos Orb is worth more than Exalted, a
> Perfect Jeweller's Orb more than a Divine). The holdings, the strat and the watched pair are demo data
> typed in through the app. In a challenge league, the same screens show that league's market.

## Guides

| I want to… | Guide |
|---|---|
| Turn currency into more currency with no farming | [Arbitrage](Trade-Arbitrage.md) |
| Buy low and list high on one market | [Flipping](Trade-Flipping.md) |
| Know what my stash is worth, convert it cheaply | [Stash and Convert](Trade-Stash.md) |
| Know which map strategy actually pays | [Strat Calculator](Trade-Strat-Calculator.md) |
| Read the market: prices, history, inflation, movers | [Economy](Trade-Economy.md) |
| Search the trade site, live search, bulk buy, regex, mods | [Searching](Trade-Searching.md) |

## Opening and docking

- **Trade tab → Pin here / Unpin to window.** Pinned, Trade sits inside Exile Desk's page. Unpinned, it is
  a normal window with its own title bar.
- Closing an unpinned window hides it rather than quitting. Exile Desk brings it back into the Trade tab.
- **Start** (Trade tab) starts Trade if it isn't running.
- **Trade journal** is the second view of the Trade tab. It lists positions you bought and sold, with the
  profit of each.

![Trade journal](img/trade-journal.png)

## The top bar

![Board](img/tr-board.png)

- **League** (left): every number in the app is for this league.
- **market … ago**: how fresh the prices are. A green dot means the market service is running.
- **Connect**: signs in to your Path of Exile account. Live search, Workspace results, bulk buy and the
  Merchant view need it. Board, Stash, Arbitrage, Strat Calculator, Regex, Mods and Economy work
  without it.
- **net worth · liquid**: your holdings from Stash, in Divine. *Liquid* is the part you could sell on the
  exchange right now.

## The five tabs

| Tab | Sub-views | What it is for |
|---|---|---|
| **Board** | – | Main prices for the league. Click a card for its 24h chart and its value in other currencies. |
| **Stash** | Stash, Merchant, Arbitrage, Strat Calculator | Your holdings and what to do with them. |
| **Trading** | Workspace, Live, Regex, Mods | Trade-site searches, live search, regex strings, mod tables. |
| **Economy** | Hold, Inflation, Top movers, Market, Spreads, Uniques | Market data over time. Spreads is the flip finder. |
| **Settings** | – | Account, notifications, travel hotkey, theme. |

Switch tabs with **Ctrl+1 … Ctrl+5**. **Ctrl+K** opens the palette: type part of a name ("arb",
"spreads", "divine") and press Enter. It finds screens and items.

![Command palette](img/tr-palette.png)

## Board

Each card is one currency in your chosen unit, with its 24h change and sparkline. Click a card:

![Divine Orb detail](img/tr-board-detail.png)

The detail shows the 24h chart, when it last traded, and **Value in other currencies**. Here
1 Divine = 1,247 Exalted = 5.66 Chaos. Use it as a quick cross-check before any trade: if the
exchange offers you much worse than this, the book is thin or someone is fishing.

## Settings

![Trade settings](img/tr-settings.png)

- **Account → Connect**: signs you in to pathofexile.com in a window of the app (needed for live search,
  bulk buy, Merchant). *Other ways to connect* takes a session id instead. The session is stored
  encrypted and only sent to pathofexile.com.
- **Notifications**: banner, sound, tone and OS notification for **Live trade pings** (a watched search
  found a listing) and **Market signals** (a currency looks about to move). **Test** plays each one.
- **Trading → Workspace**: export and import your searches. Import can merge or replace, and reads
  Exiled Exchange 2 history too.
- **Travel hotkey**: **Ctrl+G** travels to the newest ping's hideout while you stay in game.
- **Appearance**: theme and custom themes.
- Right column: gold fees (read from game data), recipes, unmapped currencies and diagnostics.

## Keys

| Key | Action |
|---|---|
| Ctrl+K | Command palette |
| Ctrl+1 … Ctrl+5 | Board, Stash, Trading, Economy, Settings |
| Ctrl+G | Travel to the seller's hideout (from a live-search hit) |

## Tips

- The league in Exile Desk's header and the league in Trade should match. Trade's own selector is at its
  top left.
- If a view says "backend unreachable", press Start on the Trade tab.
- On first start the market service and mod tables fill in by themselves; give it a minute.
- Hold and Top movers need daily history from a running challenge league. Between leagues they stay
  empty ("Nothing to hold yet").
