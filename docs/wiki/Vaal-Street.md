# Vaal Street

**Where:** in game, **Ctrl+Shift+X** with the Currency Exchange open. The page Exile Desk → Trade &
craft → **Vaal Street** holds the setup, the trade log and the tools.

Vaal Street is a panel that sits beside the in-game **Currency Exchange**. It reads the exchange's order
tables, shows the spread, suggests a flip, and types your numbers into the game's boxes. Every order is
still your click; nothing is read or sent while the panel is closed.

For finding *what* to flip before you open the exchange, see [Flipping](Trade-Flipping.md).

![Vaal Street page](img/vaal-street-page.png)

## Quick start

1. Open the Currency Exchange in game. Pick **I want** and **I have**.
2. Press **Ctrl+Shift+X**. The panel opens next to the exchange.
3. Hold **Alt**, then press **R**. Exile Desk reads the sellers, the buyers and the spread.
4. **Set order**, then right-click the game's boxes: the numbers are typed in, and the trade is logged.

Drag the panel's header to move it; it remembers the position.

## Worked example: flipping Divine for Chaos

![The panel after Alt+R on Chaos Orb ← Divine Orb](img/vaal-panel-flip.png)

*Demo read on Standard; the rates are not live market numbers.*

The panel has read **Chaos Orb ← Divine Orb**:

- **Sellers · you buy at**: the cheapest is 7.8 Chaos per Divine (445 available).
- **Buyers · you sell at**: the best bid is 6 Chaos per Divine (603 wanted).
- **Spread 30% · flip: buy at 6.1, sell at 7.7, +1.6 each**. Bid one step above the best buyer, ask one step
  under the cheapest seller, and keep the difference.

How to do it:

1. In **Flip**, Buy at 6.1, Sell at 7.7. Set the quantity. The panel shows the profit (here **+12.3 c**,
   25.2 %, for the 8 items it worked out).
2. **Set buy order**. Right-click the game's "I want" and "I have" boxes; the numbers go in. Place the order.
3. When it fills, swap the items in the exchange, **Set sell order**, right-click the boxes, place it.
4. Both trades go into the trade log; **Today +0.09** in the header is the day's result.

Before you commit, look at the depth: 445 Divines at 7.8 means your sell at 7.7 sits in front of a big
wall, which is good. If the best seller had only 2 behind it, the price could drop past yours.

**NEXT** at the bottom always says what to do next.

## Panel controls

| Do this | What happens |
|---|---|
| **Alt + R** | Reads both tables and both item names, once. Hold Alt until the tables show. |
| Hold **Alt** | Hides Exile Desk's windows so the exchange is visible. |
| **↻** | Reads the item names again without the tables. |
| Left-click a game box | Copies its number into the panel. |
| Right-click a game box | Types the panel's number into it. |
| Click a market row | Left column → Buy at, right column → Sell at. |
| **Shift** + click a row | Sends it to the other slot. |
| **Ctrl** + click a row | One price step ahead. |
| Right-click a row | Sets the quantity. |
| Wheel on a number | ±1, Shift ±10. On the quantity: Ctrl ±100. |
| **Ratio** (lock) | Click to lock it; the wheel adds a whole lot to both sides. |
| **⇆** / **⇄** | Swap the columns / turn ratios round (7 : 1 ↔ 1 : 7). |
| **Inv** | Your inventory is open and clicks miss: switch the layout. |
| **⌖** | Calibrate the reading areas. |
| **Ideas** | Opens the flip ideas window. |

Space is never used: the game rolls on it.

## Short Arbitrage

Open **Short** in the in-game Vaal Street panel. Turn on **Auto capture**, then hold Alt over Market Ratio on each pair you want to compare. **Alt+R** can also save a pair. One read saves both directions of the pair: Available Trades for the way the fields are set, Competing Trades for the reverse. You do not need to swap **I have** and **I want**. For an essence flip, capture the ways to buy and sell it and the exchange back to your starting currency. Choose the essence in **Item** to see directions still needed.

The same captures appear on the **Vaal Street** page and under **Trade → Stash → Arbitrage → Short**, laid out like Market routes. Enter how much Exalted, Chaos and Divine you can use and a gold budget. Optionally enter what gold is worth to you, in gold per Exalted, to count profit after gold.

A typical scan takes six reads: the three currency pairs (Ex ↔ C, Ex ↔ Div, C ↔ Div), then the chosen item against each currency, for example Omen of Light. The rate list on the left shows which directions are fresh (green), older than three minutes (amber) or not read yet (grey).

Short tries every start currency, or only the one you pick, and loops of up to three or four orders through at most one item, for example Divine → Omen of Light → Chaos → Divine, or Exalted → Divine → Omen → Chaos → Exalted. Each order uses one read price level in whole lots. Loops are ranked by profit valued in Exalted at the rates you read. The table also shows gold and profit per 1000 gold. Open a loop to see what to put in **I have** and **I want** for each step and what is left over. Rates expire three minutes after they are read. Check every ratio again before you place the order.

## Outbid step

**Outbid** in the Flip section sets how far ahead of the best buyer and the cheapest seller the suggested flip and Ctrl+click go. **Min** moves one price step, just enough to be first in the queue. **0.5%** to **5%** moves further for a faster fill, rounded up to whole price steps.

The workflow uses the in-game quotes and budget checks demonstrated in [Path of Stonks](https://www.youtube.com/watch?v=IsGV2rIJEE4) and the Ange section of [MazBro's trading guide](https://www.youtube.com/watch?v=19iFZukRMwE&t=795s). [Currency Exchange guide](https://mobalytics.gg/poe-2/guides/currency-exchange) · [OCR and trade sizing reference](https://github.com/danding0726/poe2-arbitrage-overlay/blob/main/README.zh-CN.md)

## Flip ideas

![Flip ideas](img/vaal-ideas-live.png)

From ExileDesk Trade's market data, **Today** or **This week**, priced in Chaos, Divine or Exalted:

- **Kulemak's Invitation**: buy ≤ 16, sell ≥ 24.2, +51.4 %, now 10, 260 a day. **BUY NOW**: the price is
  under your buy line.
- **Greater Desert Rune**: buy ≤ 0.364, sell ≥ 0.5, +37.5 %, now 0.5. **SELL NOW**: it's at your sell line.
- **Uncut Support Gem (Level 3)**: +25 %, now 0.333, buy.

The **/day** number is how many trade a day. Low numbers mean your order may sit for a long time. Click an
idea to fill the flip row, then check it live with Alt + R before placing anything: the ideas are hours
old ("2 h ago").

## Calibration

Without it, Alt + R guesses where the tables are from the window size. Calibrate once for reliable reads:

1. Open the Currency Exchange and the panel.
2. Click **⌖** in the panel header.
3. Hold Alt so the tables show and press R: the game picture freezes.
4. Drag around both tables (titles included), then the two item names. The preview shows the rows it finds;
   Save.

Redo it after a resolution or UI scale change. **Last market read** on the page shows what the last read
found (6 available, 6 competing, the two items, the spread).

## Trade log

![Trade log](img/vs-trade-log-top.png)

*Demo trades.*

Every order you place through the panel is logged: when, what you received, what you paid. The top shows
**Today** (5 trades, +0.09 div) and **7 days** (27 trades, +0.5 div), with the day's curve and a bar
per day. ✕ removes a wrong entry.

**Use case:** after a week of flipping, the 7-day bars tell you whether it's worth your time. +0.5 Divine
over 27 trades is not much; try pairs with a wider spread.

## Market history

![Market history](img/vs-market-history.png)

The best buyer and cheapest seller each time you read a pair with Alt + R (here Divine in Chaos: 7.8 and
6). Read the same pair over a few days and you see whether the spread is stable or closing.

## Quick reprice

![Quick reprice settings](img/vs-quick-reprice.png)

Lowers the prices of items you have listed, one after another.

1. Press **Ctrl+Shift+P** to turn reprice mode on (a small window stays up).
2. Right-click an item you listed. The game opens its price box; the window reads the price and offers lower
   ones: the first by **First drop** (10 %), then 5 % steps, **Suggestions** of them (5).
3. Click one: it is typed into the box. Confirm in the game (or turn on **Confirm with Enter**).
4. Next item. Press Ctrl+Shift+P again when you're done: while the mode is on, every right-click reads the
   selected text.

The reprices you make are listed here.

## Rates

![Rates](img/vs-rates.png)

The market rates (here 1 Divine = 5.71 Chaos = 1,216 Exalted). Type your own and **Save my rates**; they are
used only when the market has no price, and for the trade log's balance.

## Exchange calculator

Enter how many you have and the price; it gives the whole-number ratio to post on the exchange and what is
left over, with an optional undercut. The same calculator opens from a price on the market ticker in the
[info bars](Info-Bars.md#endgame-bars). **Ticker slots** picks which currencies the ticker shows.

## Not supported

- Vaal Street does not click Buy or Sell for you. Each order is your click.
- Reading needs the exchange in front with its tables visible. It does not read game memory.
