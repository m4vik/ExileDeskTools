# Flipping: buy low, list high

A flip uses one market's spread: place a buy order a little above the best buyer, and when it fills,
list a little under the cheapest seller. The gap between the two, minus gold fees, is your profit.

Trade finds the markets worth flipping (**Economy → Spreads**). [Vaal Street](Vaal-Street.md) reads the
live book in game and types the numbers in. Exile Desk's Vaal Street page logs what you made.

## 1. Find a market: Economy → Spreads

**Where:** Trade → Economy → **Spreads** (Ctrl+K "spreads").

![Spreads](img/tr-eco-spreads.png)

| Column | Meaning |
|---|---|
| **Buy ≈ / Sell ≈** | Typical price buyers pay and sellers ask, over the chosen window (24h, 3d, 7d). |
| **Spread** | The gap between them. This is your margin before gold fees. |
| **Traded / day** | How much changes hands. Low volume = your order may sit for hours. |
| **Hours** | How many of the last 24 hours the market traded at all. 24 = trades all day. |
| **Price** | *stable* or *volatile*. A volatile price moves faster than your flip. |
| **Enter** | The exact ratio to type for the buy order and the sell order, and how far it is from the middle. |

Turn on **hide few-trade markets** to drop books that are too thin to flip. Type in **Filter by
currency** to narrow the list.

### What a good flip looks like

From the screenshot (Standard prices, in Divine):

- **Omen of Whittling in Divine**: buy ≈ 84.81, sell ≈ 90.06, **spread 6.2 %**, about 46 traded a day,
  trades all 24 hours, **stable**. Enter: buy *85 Divine → 1 Omen*, sell *1 Omen → 90 Divine*.
  About 5 Divine per Omen before gold. A solid flip: a steady market with real volume.
- **Omen of Sinistral Annulment**: 10.7 % spread, stable, but about 14 a day. Better margin, slower to
  fill. Fine if you can leave orders up overnight.

### What to avoid

- **Omen of Sinistral Erasure**: 41.9 % spread, but **volatile** with about 20 a day. A huge spread on a
  jumpy, thin market usually means the price is moving or one side is empty. You buy and then can't sell
  at the "sell" price.
- **Mirror of Kalandra in Hinekora's Lock**: 0 % spread. Nothing to make.
- **Hours** well under 24: the market sleeps part of the day; expect slow fills.

## 2. Watch it: watched pairs and alerts

Click the **☆** on a row to add it to **Watched pairs** at the top. Set **Alert at** to the spread you
want, for example 8 %. Trade checks watched pairs every 10 minutes. When a spread opens past its
threshold you get a **Market signal**: "Spread open: Omen of Whittling / Divine Orb", with the spread and
the buy and sell prices, and an **Open** button that jumps to Spreads. Set banner, sound or OS
notification in Trade → Settings → Notifications. The same signal tells you when a new challenge league
appears on the trade site.

In the screenshot, Omen of Whittling is watched with an alert at 8 %; it is at 6.2 % now, so it waits.

## 3. Place it: Vaal Street in game

![Vaal Street panel with a flip](img/vaal-panel-flip.png)

1. In game, open the Currency Exchange with the pair (here Chaos Orb ← Divine Orb).
2. Press **Ctrl+Shift+X** for the Vaal Street panel, then hold **Alt** and press **R**. The panel reads
   the sellers and buyers and shows the spread: *Spread 30 % · flip: buy at 6.1, sell at 7.7, +1.6 each*.
3. The **Flip** section fills **Buy at** and **Sell at** one price step inside the best orders. Set
   **Qty**. The panel shows the result: *+12.3 c, +1.542 each, 25.2 %, 8 items*.
4. **Set buy order**, then right-click the game's number boxes to type the numbers. Place the order
   yourself.
5. When it fills, swap the items in the exchange, **Set sell order**, and place the sell order.

Exile Desk never clicks Buy or Sell for you.

## 4. Ideas without opening Trade

The Vaal Street page shows **Flip ideas** from Trade's market data: items to buy now or sell now, with the
buy-under and sell-over prices, the margin, the current price and the volume a day.

![Flip ideas](img/vs-flip-ideas.png)

Treat them as a shortlist. They are hours old ("ExileDesk Trade · 2 h ago"); check the live book with
Alt+R before placing anything.

## 5. Count it: trade log

Each order you place through the panel is logged. The Vaal Street page adds up today and the last
7 days, in Divine.

![Trade log (demo data)](img/vs-trade-log-top.png)

*Demo data: a week of Divine ↔ Exalted flips.*

## Spreads vs. Arbitrage

- **Spreads** is one market and two orders. It does **not** subtract gold fees: take them off the margin
  yourself. On low-value items the fee can eat a small spread whole.
- **[Arbitrage](Trade-Arbitrage.md)** chains several markets and counts the gold of every step.

## Checklist before every flip

1. Spread is above your gold fee, with room to spare.
2. Traded / day is many times your quantity.
3. Hours near 24 and price *stable*.
4. Alt+R in game shows the book still matches the Spreads row.
5. Size small first; scale up once the first round fills.
