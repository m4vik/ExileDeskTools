# Conveyor

**Where:** Exile Desk → Trade & craft → **Conveyor**.

You come back from a mapping session with a tab full of waystones and tablets. Which ones are worth
listing, which should you run yourself, and which are dangerous for your build? Conveyor prices the whole
pile in one pass and sorts it for you.

![Conveyor with a demo batch of 8 items](img/page-conveyor.png)

*The batch in the screenshot is the page's built-in **Demo**. Prices are Standard estimates.*

## The three steps

1. **Capture**: press **Start listening**, then hover items in your stash in game and press **Ctrl+C**.
   Each press adds one item (one key press is one action, as the game's rules require). You can also copy
   items yourself and press **Ctrl+V** on this page.
2. **Price**: with **Auto** on, each item is priced as it arrives. **Reprice all** fetches fresh prices
   for the whole batch.
3. **Sell**: choose your listing threshold (here **15+ ex**). Everything worth at least that goes on the
   sell pile. **Copy sell regex** gives you a search string (up to 250 characters) that lights up exactly
   those items in your stash, so you can move them to a sale tab.

## Reading the batch

The summary row adds it up: **Batch value 1.5 Divine** for 8 items, and the verdicts:

| Verdict | Meaning |
|---|---|
| **Sell** | Worth listing at or above your threshold. |
| **Run** | Good enough to run yourself, not worth much to a buyer. |
| **Reroll** | Weak roll; put another currency into it or vendor it. |
| **Dangerous** | Has a mod that is dangerous for most builds (for example no regeneration, extra elemental damage). Reroll it or sell it to someone who can run it. |

Each row shows the item, its **roll score** bar (0–100), whether the price is an **Estimate** (no exact
listings, priced from similar rolls) or a **Trade price**, the value and the verdict. Sort by **Value**
or other columns. **Stash grid** shows the items in the 12×12 or 24×24 quad layout so you can find them.

## Item details

Click a row. In the screenshot, **Gilded Sanctum** (Waystone, Tier 15):

- **Price**: 30 Exalted, an estimate (no exact listings).
- **Roll score**: 84 / 100. "Strong combination (Item Rarity + Pack Size + More rare monsters). Worth
  listing for sale or running fully juiced."
- The mods behind the score: 108% Rarity of Items, 31% Pack Size, 48% more Rare Monsters, each marked
  **Valuable +22**.

If a mod is marked wrong, **left-click** it to toggle valuable, **right-click** to toggle dangerous. Your
choice is remembered (see **Mod rules**).

Buttons: **Open Trade** (searches the trade site for similar items), **Refresh price**, **To roller**
(sends it to the Rolling helper), **Remove**.

## Worked example: one session's loot

The demo batch, sorted by value:

| Item | Score | Value | Verdict |
|---|---|---|---|
| Precursor Tablet of Undertaking (extra rare-monster mod) | 96 | 45 ex | Sell |
| Gilded Sanctum, T15 | 84 | 30 ex | Sell |
| Quiet Crossing, T15 | 84 | 30 ex | Sell |
| Grim Crossing, T16 (extra random map mods) | 100 | 30 ex | Sell |
| Bountiful Abyss Precursor Tablet of Hoards | 73 | 20 ex | Sell |
| Dense Breach Precursor Tablet of Splinters | 60 | 20 ex | Run |
| Blighted Route, T15 (1 dangerous mod) | 36 | 2 ex | Dangerous, reroll |
| Hollow Wastes, T14 | 0 | 1 ex | Reroll |

What to do: list the top five (about 155 Exalted together), run the Breach tablet in your next map, and
put the last two in the reroll pile. **Copy sell regex**, paste it into your stash search, and drag the
lit items to your sale tab.

The tablet of Splinters is worth 20 ex but says **Run**: its value is in what it gives you in the map,
not in the sale price, so the app suggests using it.

## Rolling helper

The second tab. Pick a profile (**T15/T16 Juice**, **Abyss**, **Delirium**, **Breach**, **Ritual
Tablet**…), paste or copy in a waystone or tablet, and you get a live roll score and a regex for the mods
that profile wants. Roll it with currency until the score is high enough, then send it back to the
conveyor.

## Other buttons

- **Settings / Paste**: the stash tab name, grid size (Normal 12×12 or Quad 24×24), the **roll profile**
  used to score items, and a box to paste item text by hand.
- **Mod rules**: which mods count as valuable or dangerous, and how much each weighs.
- The **Sell / Run / Reroll / Dangerous** counters are filters: click one to show only those items.
- **Demo**: loads the example batch above. **Clear** (Shift+Delete) empties the batch; Ctrl+Z undoes it.
- **Overlay / Guide / Timer / Links / Bars** (top right): open the in-game overlays.

## Trade whispers

When someone whispers you to buy an item, Exile Desk shows a card in the corner of the screen (bottom
right in the screenshot):

> **FrostBuyer** 11:02:10 · Gilded Sanctum Waystone (Tier 15) · 35 ex · Tab "Tablets & Waystones" X:1 Y:1

It tells you who, what, the offered price and exactly where the item is in your stash. The buttons send
the usual replies to the game for you:

| Button | Sends |
|---|---|
| **Invite** | `/invite player` |
| **1 min** | `@player 1 min, in map` |
| **Trade** | `/tradewith player` |
| **Ty** | `@player ty!` |
| **Sold** | `@player sold, sry` |

✕ closes the card. **Test @From whisper** (top right of Conveyor) shows a sample card so you can check
where it appears.

**Use case:** you're in the middle of a map when a buyer whispers. Press **1 min**, finish the map, go
to your hideout, press **Invite**, then **Trade**. The stash position on the card means you don't hunt
for the item.
