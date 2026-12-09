# Vaal Street

Vaal Street is a panel that sits beside the in-game **Currency Exchange**. It reads the exchange's
order tables, shows the spread, helps you pick a flip, and types your numbers into the game for you.
Everything happens on your input: nothing is read or sent while the panel is closed.

![Vaal Street page in Exile Desk](img/page-vaal-street.png)

The page is where you set up and review. The panel is the small window you use in game.

## What you need

- Path of Exile 2 running, with the Currency Exchange open. Pick **I want** and **I have** first.
- Exile Desk running, with **Ctrl+Shift+X** (the panel key) not taken by another app.

## Quick start

1. Open the Currency Exchange in the game and choose your two currencies.
2. Press **Ctrl+Shift+X**. The panel opens next to the exchange.
3. Hold **Alt**, then press **R**. Exile Desk reads the sellers, the buyers and the spread.
4. Pick a row, or type your numbers, then place the order yourself in the game.

If the panel opens over the wrong spot, drag its header to move it. It remembers the position.

![The Vaal Street panel](img/vaal-panel.png)

## Reading the market

- **Alt + R** reads the two tables ("Available trades" and "Competing trades") and both item names,
  once. Hold Alt until the tables show; if the read is nearly empty, hold a moment longer, then press R.
- **Alt** hides Exile Desk's windows while you hold it, so the exchange is visible.
- **↻** reads the item names again without reading the tables.
- The **Market** section lists **Sellers · you buy at** (cheapest offers) and **Buyers · you sell at**
  (best bids). The **Spread** line shows the gap between them.
- **⌖ Calibrate**: if the reading is off after a game update or a different screen size, press it. The
  next Alt + R freezes the game picture, and you draw the areas on it. The calibration is saved.

## Setting an order

- **Left-click a number box in the game**: the number is copied into the panel.
- **Right-click a number box in the game**: the panel's number is typed into it.
- **Click a market row**: it fills the buy or sell slot of its column.
  - **Shift + click**: sends it to the other slot.
  - **Ctrl + click**: one price step ahead.
  - **Right-click a row**: sets the quantity to it.
- **Wheel on a number**: ±1, Shift ±10. On the quantity: ±1, Shift ±10, Ctrl ±100.
- **Ratio**: click the lock to lock it. The wheel adds one lot to both sides.
- **⇆** swaps the two columns. **⇄** turns both columns round (7 : 1 ↔ 1 : 7).
- **Set buy order / Set sell order** puts the numbers in the panel for that side. Selling needs the
  items swapped in the exchange first.

![The panel's ideas window](img/vaal-ideas.png)

## Flip ideas

**Ideas** lists flip suggestions from the market you read: buy one step above the best buyer, sell one
step under the cheapest seller. When those two meet there is no profit left, and the idea says so.
Switch the currency with the small buttons on the Flip section.

## Trade log

Every order you place is written to the trade log, with the two item names read on screen. The
Vaal Street page shows the log and the day's balance.

## Inventory open?

With your inventory open, the exchange window sits to the left of the centre. If your clicks miss the
boxes, press **Inv** in the panel to switch the layout. Press it again to switch back.

## Settings

- **Panel key**: Ctrl+Shift+X by default. Change it in Settings → Hotkeys.
- **Calibration (⌖)** and the saved panel position are kept between sessions.

## Examples

**A quick flip between two currencies**
1. Open the exchange with the pair you want to flip, press Ctrl+Shift+X, then Alt + R.
2. Look at the spread. If the best buyer and the cheapest seller are a step or two apart, use **Ideas**.
3. Click the idea's buy price (it goes into the buy box), then Set buy order. Place it in the game.
4. Swap the columns with ⇆, click the sell price, Set sell order, and place that order too.

**Fixing a bad read**
1. The tables show fewer rows than the game, or the item names are wrong.
2. Press **⌖** once, then Alt + R. Draw the table areas on the frozen picture.
3. Alt + R again. The next reads use the new areas.

**Typing a number into the game**
1. Set your price in the panel with the wheel (±1, Shift ±10).
2. Right-click the game's price box. The number is typed for you. You still press the exchange's own button.

## Not supported

- Space is never touched: the game rolls on it.
- Vaal Street does not click Buy or Sell for you. Each order is your click.
- Reading needs the exchange in front and its tables visible. It does not read from memory.
- The screenshots in this wiki are from the browser preview with sample data. The in-game panel needs
  the game running.
